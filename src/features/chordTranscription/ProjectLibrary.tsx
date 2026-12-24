import { useEffect, useRef, useState } from 'react';
import record from './library-record.svg';
import type { Project } from './projects';

const projectDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

interface ProjectLibraryProps {
  projects: Project[];
  disabled: boolean;
  onNew: () => void;
  root?: string;
  pending?: string;
  onConnect: () => void;
  onRefresh: () => void;
  onSwitch: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}

export function ProjectLibrary({
  projects,
  disabled,
  onNew,
  root,
  pending,
  onConnect,
  onSwitch,
  onRefresh,
  onOpen,
  onDelete,
}: ProjectLibraryProps) {
  const [target, setTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (target && !dialog.current?.open) dialog.current?.showModal();
  }, [target]);

  function dismiss() {
    dialog.current?.close();
    setTarget(null);
    deleteButton.current?.focus();
  }

  async function confirmDelete() {
    if (!target || deleting) return;
    setDeleting(true);
    setError('');
    try {
      await onDelete(target.id);
      dialog.current?.close();
      setTarget(null);
      heading.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除未完成，请重试。');
    } finally {
      setDeleting(false);
    }
  }

  if (!root)
    return (
      <section className="library-welcome" aria-label="歌曲库">
        <img src={record} width="208" height="141" alt="" />
        <h2 ref={heading} tabIndex={-1}>
          {pending ? '重新连接歌曲库' : '建立你的歌曲库'}
        </h2>
        <p>
          {pending ? (
            <>允许访问「{pending}」，继续上次的练习。</>
          ) : (
            <>
              选择一个本地文件夹，
              <wbr />
              <span>自动保存原曲、和弦谱和分轨。</span>
            </>
          )}
        </p>
        <button
          className="transcription-primary"
          disabled={disabled}
          onClick={pending ? onConnect : onSwitch}
        >
          <svg
            width="19"
            height="19"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2M3 18l2-7h18l-2.3 8a1.5 1.5 0 0 1-1.5 1H5a2 2 0 0 1-2-2Z" />
          </svg>
          {pending ? '连接工作区' : '选择工作区'}
        </button>
        {pending && (
          <button className="library-change" disabled={disabled} onClick={onSwitch}>
            选择其他文件夹
          </button>
        )}
      </section>
    );
  return (
    <section className="transcription-library" aria-labelledby="transcription-library-heading">
      <header className="transcription-library-toolbar">
        <div className="library-location">
          <h2 id="transcription-library-heading" ref={heading} tabIndex={-1}>
            歌曲库
          </h2>
          <button
            disabled={disabled}
            onClick={onSwitch}
            title="切换工作区"
            aria-label={`切换工作区，当前为${root}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
            <span>{root}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m7 10 5 5 5-5" />
            </svg>
          </button>
        </div>
        <div className="transcription-actions">
          <button disabled={disabled} onClick={onRefresh} aria-label="刷新" title="刷新歌曲库">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 10a8 8 0 1 0-.9 6M20 4v6h-6" />
            </svg>
          </button>
          {projects.length > 0 && (
            <button className="transcription-primary" disabled={disabled} onClick={onNew}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14M12 5v14" />
              </svg>
              导入歌曲
            </button>
          )}
        </div>
      </header>
      {projects.length === 0 ? (
        <div className="library-welcome library-first-song">
          <img src={record} width="152" height="103" alt="" />
          <h3>导入第一首歌</h3>
          <p>导入后会在工作区保存一份音频副本。</p>
          <button className="transcription-primary" disabled={disabled} onClick={onNew}>
            导入歌曲
          </button>
        </div>
      ) : (
        <ul className="transcription-project-list">
          {projects.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                className="transcription-project-open"
                disabled={disabled}
                onClick={() => onOpen(project.id)}
              >
                <span className="transcription-project-name">{project.id}</span>
                <span className="transcription-project-status">
                  <time dateTime={new Date(project.updatedAt).toISOString()}>
                    {projectDate.format(project.updatedAt)}
                  </time>
                </span>
              </button>
              <button
                type="button"
                className="transcription-project-delete"
                title="删除歌曲"
                aria-label={`删除「${project.id}」`}
                disabled={disabled}
                onClick={(event) => {
                  deleteButton.current = event.currentTarget;
                  setError('');
                  setTarget(project);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 6h18M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      {target && (
        <dialog
          ref={dialog}
          className="transcription-delete-dialog"
          aria-labelledby="transcription-delete-title"
          onCancel={(event) => {
            event.preventDefault();
            if (!deleting) dismiss();
          }}
        >
          <h3 id="transcription-delete-title">删除「{target.id}」？</h3>
          <p>将永久删除工作区中的「{target.id}」文件夹，包括原曲副本、谱面和分轨。</p>
          {error && (
            <p className="transcription-save-error" role="alert">
              {error}
            </p>
          )}
          <div className="transcription-actions">
            <button type="button" autoFocus disabled={deleting} onClick={dismiss}>
              取消
            </button>
            <button
              type="button"
              className="transcription-delete-confirm"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? '正在删除…' : '永久删除'}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
