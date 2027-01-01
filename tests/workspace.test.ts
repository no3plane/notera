// @vitest-environment node
import { it, expect } from 'vitest';
import {
  importSong,
  loadSong,
  listProjects,
  saveProject,
  deleteProject,
  writeFile,
} from '../src/features/chordTranscription/projects';
import { defaultMix } from '../src/features/chordTranscription/listening';

function directory(name = '工作区'): FileSystemDirectoryHandle {
  const children = new Map<string, FileSystemDirectoryHandle | FileSystemFileHandle>();
  function missing(): never {
    throw new DOMException('Missing', 'NotFoundError');
  }
  return {
    name,
    kind: 'directory',
    async *keys() {
      yield* children.keys();
    },
    async *values() {
      yield* children.values();
    },
    async getDirectoryHandle(id: string, options?: { create: boolean }) {
      if (!children.has(id) && options?.create) children.set(id, directory(id));
      return children.get(id) ?? missing();
    },
    async getFileHandle(id: string, options?: { create: boolean }) {
      if (!children.has(id) && options?.create) {
        let data = new File([], id);
        children.set(id, {
          name: id,
          kind: 'file',
          getFile: async () => data,
          createWritable: async () => ({
            write: async (value: Blob | string) => {
              data = new File([value], id);
            },
            close: async () => {},
          }),
        } as unknown as FileSystemFileHandle);
      }
      return children.get(id) ?? missing();
    },
    async removeEntry(id: string) {
      if (!children.delete(id)) missing();
    },
  } as unknown as FileSystemDirectoryHandle;
}

it('reopens a copied folder with its own audio, score and mix', async () => {
  const root = directory();
  const file = new File(['audio'], '晴天.mp3');
  const song = await importSong(root, file);
  const copy = await importSong(root, file);
  expect(copy.project.id).toBe('晴天 (2)');
  const project = {
    ...song.project,
    duration: 60,
    mix: defaultMix,
    analysis: {
      mode: 'basic' as const,
      meter: '4/4' as const,
      beats: [{ time: 0, id: 1, chord: 'C' }],
    },
  };
  await saveProject(song.directory, project);
  const metadata = await (await song.directory.getFileHandle('project.json')).getFile();
  const data = JSON.parse(await metadata.text());
  expect(data).not.toHaveProperty('name');
  expect(data).not.toHaveProperty('position');
  const other = directory();
  const folder = await other.getDirectoryHandle('复制', { create: true });
  for (const name of ['project.json', 'original.mp3']) {
    const file = await (await song.directory.getFileHandle(name)).getFile();
    await writeFile(folder, name, file);
  }
  const reopened = await loadSong(other, '复制');
  expect(reopened.project).toEqual({ ...project, id: '复制' });
  expect(await reopened.audio.text()).toBe('audio');
  expect((await listProjects(root)).projects).toHaveLength(2);
  await deleteProject(root, song.project.id);
  expect((await listProjects(root)).projects).toEqual([copy.project]);
});

it('skips malformed projects and refuses to remove folders containing unrelated files', async () => {
  const root = directory();
  const song = await importSong(root, new File(['audio'], '测试.wav'));
  const tracks = await song.directory.getDirectoryHandle('stems', { create: true });
  await writeFile(tracks, 'bass.opus', 'test');
  await writeFile(song.directory, 'notes.txt', 'keep');
  const bad = await root.getDirectoryHandle('bad', { create: true });
  await writeFile(bad, 'project.json', '{');
  expect(await listProjects(root)).toEqual({ projects: [song.project], skipped: 1 });
  await expect(deleteProject(root, song.project.id)).rejects.toThrow('其他文件');
  expect(await (await tracks.getFileHandle('bass.opus')).getFile()).toHaveProperty('size', 4);
  await song.directory.removeEntry('notes.txt');
  await deleteProject(root, song.project.id);
  expect((await listProjects(root)).projects).toHaveLength(0);
});

it('restores lyrics, numbered notes and timing edits after reopening and resaving another setting', async () => {
  const root = directory();
  const { directory: folder, project } = await importSong(root, new File(['audio'], '练习.mp3'));
  const lyrics = {
    label: '练习',
    lrc: '[00:01]甲乙丙\n[00:05]丁戊',
    shift: -100,
    notes: { 0: ["1'3", '', '6,'], 1: ['2'] },
    timings: { 1: 5.2 },
  };
  await saveProject(folder, { ...project, duration: 10, lyrics });
  expect((await listProjects(root)).projects[0].lyrics).toEqual(lyrics);
  const reopened = await loadSong(root, project.id);
  expect(reopened.project.lyrics).toEqual(lyrics);
  await saveProject(folder, { ...reopened.project, songKey: 'G 大调' });
  expect((await loadSong(root, project.id)).project.lyrics).toEqual(lyrics);
});
