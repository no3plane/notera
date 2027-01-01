import { validNotes, type MelodyNotes } from './NoteEntry';
import { METERS, MIN_BEAT_GAP } from './score';
import type { Beat, Score } from './score';
import type { Mix } from './listening';
import { stems } from './stemWave';
import { decodeNcm } from './ncm';

export const ANALYSIS_LABELS = {
  basic: '快速识别',
  enhanced: 'AI智能识别',
} as const;
export type AnalysisMode = keyof typeof ANALYSIS_LABELS;

interface Analysis extends Score {
  mode: AnalysisMode;
}

export const EMPTY_BEAT_GRID: Score = {
  beats: [],
  meter: '4/4',
};

export interface SongSection {
  time: number;
  name: string;
}

export interface Project {
  id: string;
  audioName: string;
  mix?: Mix;
  duration: number;
  analysis: Analysis | null;
  songKey?: string;
  lyrics?: {
    label: string;
    lrc: string;
    shift: number;
    notes?: MelodyNotes;
    timings?: Record<number, number>;
  };
  sections?: SongSection[];
  updatedAt: number;
}

export interface Song {
  project: Project;
  audio: Blob;
  directory: FileSystemDirectoryHandle;
}

function validProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Project;
  if (
    typeof p.audioName !== 'string' ||
    !/^original\.[a-z0-9]+$/i.test(p.audioName) ||
    !Number.isFinite(new Date(p.updatedAt).getTime()) ||
    typeof p.updatedAt !== 'number' ||
    (p.mix !== undefined &&
      !stems.every((key) => {
        const v = p.mix?.[key];
        return (
          v &&
          Number.isFinite(v.volume) &&
          v.volume >= 0 &&
          v.volume <= 100 &&
          typeof v.solo === 'boolean' &&
          typeof v.muted === 'boolean'
        );
      })) ||
    !Number.isFinite(p.duration) ||
    p.duration < 0
  ) {
    return false;
  }
  if (
    p.songKey !== undefined &&
    (typeof p.songKey !== 'string' || !/^[A-G][#b♯♭]? [大小]调$/.test(p.songKey))
  )
    return false;
  if (p.sections !== undefined && !validSections(p.sections, p.duration)) return false;
  if (
    p.lyrics !== undefined &&
    (!p.lyrics ||
      typeof p.lyrics.label !== 'string' ||
      typeof p.lyrics.lrc !== 'string' ||
      !Number.isFinite(p.lyrics.shift) ||
      (p.lyrics.notes !== undefined && !validNotes(p.lyrics.notes)) ||
      (p.lyrics.timings !== undefined &&
        (!p.lyrics.timings ||
          typeof p.lyrics.timings !== 'object' ||
          Array.isArray(p.lyrics.timings) ||
          !Object.values(p.lyrics.timings).every(Number.isFinite))))
  )
    return false;
  const { analysis } = p;
  return (
    analysis === null ||
    (analysis != null &&
      Object.hasOwn(ANALYSIS_LABELS, analysis.mode) &&
      validBeatGrid(analysis, p.duration))
  );
}

function validSections(sections: SongSection[], duration: number): boolean {
  if (!Array.isArray(sections)) return false;
  let previous = -Infinity;
  for (const section of sections) {
    if (
      !section ||
      !Number.isFinite(section.time) ||
      section.time < 0 ||
      section.time >= duration ||
      section.time <= previous ||
      typeof section.name !== 'string'
    )
      return false;
    previous = section.time;
  }
  return true;
}

function validBeatGrid(p: Score, duration: number): boolean {
  if (!p || typeof p !== 'object' || !Object.hasOwn(METERS, p.meter) || !Array.isArray(p.beats))
    return false;
  const ids = new Set<number>();
  let lastTime = -Infinity;
  for (const beat of p.beats as Beat[]) {
    if (
      !beat ||
      !Number.isSafeInteger(beat.id) ||
      beat.id <= 0 ||
      ids.has(beat.id) ||
      !Number.isFinite(beat.time) ||
      beat.time < 0 ||
      beat.time >= duration ||
      beat.time - lastTime < MIN_BEAT_GAP ||
      typeof beat.chord !== 'string'
    )
      return false;
    ids.add(beat.id);
    lastTime = beat.time;
  }
  return (
    (p.fixedMeasureGrouping === undefined || typeof p.fixedMeasureGrouping === 'boolean') &&
    (p.downbeatIds === undefined ||
      (Array.isArray(p.downbeatIds) &&
        new Set(p.downbeatIds).size === p.downbeatIds.length &&
        p.downbeatIds.every((id) => ids.has(id))))
  );
}

type Directory = FileSystemDirectoryHandle;
export interface Workspace extends Directory {
  queryPermission(options: typeof access): Promise<PermissionState>;
  requestPermission(options: typeof access): Promise<PermissionState>;
}
export const access = { mode: 'readwrite' } as const;
export function pickDirectory() {
  const picker = (
    window as Window & { showDirectoryPicker?: (options: typeof access) => Promise<Workspace> }
  ).showDirectoryPicker;
  if (!picker) throw Error('请使用支持文件夹读写的桌面浏览器，通过 HTTPS 或 localhost 打开。');
  return picker.call(window, access);
}

// Only the last directory handle lives in the browser.
export async function workspaceHandle(save?: Workspace) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('notera-workspace', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('handles');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<Workspace | undefined>((resolve, reject) => {
      const tx = db.transaction('handles', save ? 'readwrite' : 'readonly');
      const store = tx.objectStore('handles');
      const req = save ? store.put(save, 'root') : store.get('root');
      tx.oncomplete = () => resolve(save ?? req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function writeFile(dir: Directory, name: string, data: Blob | string) {
  const file = await dir.getFileHandle(name, { create: true });
  const stream = await file.createWritable();
  try {
    await stream.write(data);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export async function readFile(dir: Directory, name: string) {
  return (await dir.getFileHandle(name)).getFile();
}

async function readProject(dir: Directory): Promise<Project> {
  const data = JSON.parse(await (await readFile(dir, 'project.json')).text());
  if (!validProject(data)) throw Error('歌曲信息损坏');
  return { ...data, id: dir.name };
}

export async function listProjects(root: Directory) {
  const projects: Project[] = [];
  let skipped = 0;
  for await (const dir of root.values()) {
    if (dir.kind !== 'directory') continue;
    try {
      projects.push(await readProject(dir));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) skipped++;
    }
  }
  return { projects: projects.sort((a, b) => b.updatedAt - a.updatedAt), skipped };
}

export function saveProject(dir: Directory, { id, ...data }: Project) {
  return writeFile(dir, 'project.json', JSON.stringify(data, null, 2));
}

export async function loadSong(root: Directory, id: string): Promise<Song> {
  const directory = await root.getDirectoryHandle(id);
  const project = await readProject(directory);
  const audio = await readFile(directory, project.audioName);
  if (!audio.size) throw Error('原曲为空');
  return { project, audio, directory };
}

export async function importSong(root: Directory, file: File) {
  const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1];
  if (!file.size || !ext) throw Error('请选择有效音频文件');
  let audioData: Blob = file;
  let audioExt = ext;
  if (ext.toLowerCase() === 'ncm') {
    const decoded = await decodeNcm(file);
    audioData = decoded.audio;
    audioExt = decoded.ext;
  }
  const base =
    file.name
      .slice(0, -ext.length - 1)
      .replace(/[<>:"/\\|?*]/g, '_')
      .slice(0, 100)
      .replace(/[. ]+$/, '') || '歌曲';
  const taken = new Set<string>();
  for await (const name of root.keys()) taken.add(name.toLowerCase());
  let id = base;
  for (let i = 2; taken.has(id.toLowerCase()); i++) id = base + ' (' + i + ')';
  const directory = await root.getDirectoryHandle(id, { create: true });
  if (!(await directory.keys().next()).done) throw Error('目录已存在，请刷新后重试');
  const project: Project = {
    id,
    audioName: 'original.' + audioExt,
    duration: 0,
    analysis: null,
    updatedAt: Date.now(),
  };
  await writeFile(directory, project.audioName, audioData);
  await saveProject(directory, project);
  return loadSong(root, id);
}

export async function deleteProject(root: Directory, id: string) {
  const dir = await root.getDirectoryHandle(id);
  const project = await readProject(dir);
  // Never recursively remove unrelated files from a user directory.
  const names = [];
  for await (const entry of dir.values()) {
    if ((entry.name === 'stems') !== (entry.kind === 'directory'))
      throw Error('目录结构异常，已停止删除。');
    names.push(entry.name);
  }
  for (const name of names) {
    if (name !== 'project.json' && name !== project.audioName && name !== 'stems')
      throw Error('目录包含其他文件，请在文件管理器中处理。');
  }
  if (names.includes('stems')) {
    const tracks = await dir.getDirectoryHandle('stems');
    for await (const entry of tracks.values()) {
      if (entry.kind !== 'file' || !stems.some((key) => entry.name === key + '.opus'))
        throw Error('分轨目录包含其他文件，请在文件管理器中处理。');
    }
    for (const key of stems) await removeIfPresent(tracks, key + '.opus');
    await dir.removeEntry('stems');
  }
  await removeIfPresent(dir, project.audioName);
  await dir.removeEntry('project.json');
  await root.removeEntry(id);
}

export async function removeIfPresent(dir: Directory, name: string) {
  try {
    await dir.removeEntry(name);
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
  }
}
