import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  access,
  workspaceHandle,
  pickDirectory,
  listProjects,
  loadSong,
  importSong,
  deleteProject,
  saveProject,
  type Project,
  type Workspace,
  type Song,
} from './projects';
import { ProjectLibrary } from './ProjectLibrary';
import { SongWorkspace } from './SongWorkspace';
import record from './library-record.svg';
import './transcription.css';

export default function ChordTranscription() {
  if ('showDirectoryPicker' in window && typeof window.showDirectoryPicker === 'function')
    return <WorkspaceLibrary />;

  const insecure = window.isSecureContext === false;
  return (
    <section className="transcription" data-ui>
      <section className="library-welcome" aria-label="歌曲库">
        <img src={record} width="208" height="141" alt="" />
        <h2>{insecure ? '当前连接无法访问本地文件夹' : '当前浏览器暂不支持扒歌'}</h2>
        <p>
          扒歌需要读写本地文件夹，才能保存原曲、和弦谱和分轨。
          <br />
          {insecure ? '请通过 HTTPS 或 localhost 打开。' : '请使用桌面版 Chrome 或 Edge 打开。'}
        </p>
      </section>
    </section>
  );
}

function WorkspaceLibrary() {
  const [root, setRoot] = useState<Workspace>();
  const [pending, setPending] = useState<Workspace>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [song, setSong] = useState<Song | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [status, setStatus] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  const [savingTracks, setSavingTracks] = useState(false);
  const current = useRef<Song | null>(null);
  const writes = useRef(Promise.resolve(true));
  const saveTimer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    const next = current.current;
    if (!next || saveTimer.current === undefined) return writes.current;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    setStatus('saving');
    // Serialize writes and skip snapshots superseded while waiting.
    writes.current = writes.current.then(async () => {
      if (current.current !== next) return false;
      try {
        await saveProject(next.directory, next.project);
        if (current.current === next) setStatus('saved');
        return true;
      } catch {
        if (current.current === next) setStatus('error');
        return false;
      }
    });
    return writes.current;
  }, []);

  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  useEffect(() => {
    if (savingTracks || status !== 'saved') return;
    const timer = window.setTimeout(() => setStatus('idle'), 1600);
    return () => window.clearTimeout(timer);
  }, [savingTracks, status, song]);

  useEffect(() => {
    if (!savingTracks && (status === 'idle' || status === 'saved')) return;
    const warn = (event: BeforeUnloadEvent) => {
      void flush();
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [savingTracks, status, flush]);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [song?.directory]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError(e instanceof Error ? e.message : '无法访问工作区，请重新连接。');
    } finally {
      setBusy(false);
    }
  }

  const scan = useCallback(async (dir: Workspace) => {
    const result = await listProjects(dir);
    setProjects(result.projects);
    setWarning(result.skipped ? '部分歌曲信息无法读取，已跳过。' : '');
    setRoot(dir);
    setPending(undefined);
  }, []);

  useEffect(() => {
    let active = true;
    void run(async () => {
      if (!window.indexedDB) return;
      const dir = await workspaceHandle();
      if (!dir || !active) return;
      if ((await dir.queryPermission(access)) === 'granted') await scan(dir);
      else setPending(dir);
    }).then(() => {
      if (active) setRestoring(false);
    });
    return () => {
      active = false;
    };
  }, [scan]);

  function connect(dir?: Workspace) {
    void run(async () => {
      const handle = dir ?? (await pickDirectory());
      if ((await handle.requestPermission(access)) !== 'granted')
        throw Error('需要工作区读写权限，请重新选择文件夹。');
      await scan(handle);
      try {
        await workspaceHandle(handle);
      } catch {
        setWarning('未能记住工作区，下次需要重新选择。');
      }
    });
  }

  function open(read: () => Promise<Song>) {
    void run(async () => {
      const next = await read();
      current.current = next;
      setSong(next);
      setStatus('idle');
    });
  }

  const update = useCallback(
    (id: string, changes: Partial<Project>) => {
      const prev = current.current;
      if (!prev || prev.project.id !== id) return;
      const next = { ...prev, project: { ...prev.project, ...changes, updatedAt: Date.now() } };
      current.current = next;
      setSong(next);
      setStatus('pending');
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(flush, 500);
    },
    [flush],
  );

  async function close() {
    if (status === 'error' && !confirm('有未保存的修改，仍要离开吗？')) return;
    const snapshot = current.current;
    if (saveTimer.current !== undefined && (!(await flush()) || current.current !== snapshot))
      return;
    current.current = null;
    setStatus('idle');
    setSong(null);
    if (root) void run(() => scan(root));
  }

  if (restoring) return null;

  return (
    <section className="transcription" aria-label={song ? '扒歌工作区' : undefined} data-ui>
      <input
        ref={input}
        type="file"
        hidden
        accept="audio/*,.flac,.m4a,.opus,.wav,.mp3,.ncm"
        aria-label="本地音频文件"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && root) open(() => importSong(root, file));
        }}
      />
      {song ? (
        <SongWorkspace
          onSaving={setSavingTracks}
          song={song}
          onUpdate={update}
          headingRef={heading}
          onBack={close}
          backDisabled={savingTracks || status === 'saving'}
          saveStatus={
            <p>
              {status === 'error' ? (
                <span role="alert" className="transcription-save-error">
                  保存失败{' '}
                  <button
                    onClick={() => {
                      update(song.project.id, {});
                      void flush();
                    }}
                  >
                    重试
                  </button>
                </span>
              ) : (
                <span
                  role="status"
                  className="song-save-status"
                  data-state={savingTracks ? 'saving' : status}
                >
                  {savingTracks
                    ? '正在保存分轨…'
                    : status === 'saving' || status === 'pending'
                      ? '保存中…'
                      : status === 'saved'
                        ? '✓ 已保存'
                        : ''}
                </span>
              )}
            </p>
          }
        />
      ) : (
        <ProjectLibrary
          projects={projects}
          disabled={busy}
          root={root?.name}
          pending={pending?.name}
          onConnect={() => connect(pending)}
          onSwitch={() => connect()}
          onRefresh={() => root && void run(() => scan(root))}
          onNew={() => input.current?.click()}
          onOpen={(id) => root && open(() => loadSong(root, id))}
          onDelete={async (id) => {
            if (root) {
              await deleteProject(root, id);
              await scan(root);
            }
          }}
        />
      )}
      {(error || (!song && warning)) && (
        <p className="transcription-feedback" role="alert">
          {error || warning}
        </p>
      )}
    </section>
  );
}
