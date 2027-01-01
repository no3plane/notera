import { initialListening } from '../src/features/chordTranscription/listening';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import * as beatAnalysis from '../src/features/chordTranscription/beatAnalysis';
import { ScoreGrid } from '../src/features/chordTranscription/ScoreGrid';
import { SongWorkspace } from '../src/features/chordTranscription/SongWorkspace';
import * as transcriptionProjects from '../src/features/chordTranscription/projects';
import * as transcriptionPlayback from '../src/features/chordTranscription/usePlayback';
import { CHORD_NAVIGATION_KEY } from '../src/lib/chordPracticeNavigation';
import { readConnectionProgress } from '../src/lib/connectionPractice';
import { GUITAR_PROGRESS_KEY, readGuitarProgress } from '../src/lib/guitarChords';
import { PROGRESS_KEY } from '../src/lib/progress';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens recall and reference directly and restores the task when returning to chords', () => {
  render(<App />);
  click('和弦');
  click('看题按弦');
  expect(screen.getByRole('button', { name: '按好了，核对指法' })).toBeTruthy();
  expect(screen.queryByRole('group', { name: '实琴练习内容' })).toBeNull();
  expect(screen.queryByRole('button', { name: '实琴和弦' })).toBeNull();
  click('指法参考');
  expect(screen.getByRole('group', { name: '本调七个和弦' })).toBeTruthy();
  click('音程');
  click('和弦');
  expect(screen.getByRole('button', { name: '指法参考', pressed: true })).toBeTruthy();
});

it('removes pair practice from desktop, mobile and connection controls', () => {
  render(<App />);
  click('和弦');
  expect(screen.queryByRole('button', { name: '两和弦专项' })).toBeNull();
  expect(screen.queryByRole('option', { name: '两和弦专项' })).toBeNull();
  click('和弦连接');
  expect(screen.queryByText('拆开练一对')).toBeNull();
  expect(screen.queryByRole('button', { name: /^单练 / })).toBeNull();
  expect(screen.queryByRole('group', { name: '选择两个和弦' })).toBeNull();
  expect(screen.getByLabelText('本轮进行').textContent).toBe('C → G → Am → F');
});

it('uses the grouped mobile task selector and goes directly to suspended-only tasks', () => {
  render(<App />);
  click('和弦');
  const picker = screen.getByRole('combobox', { name: '当前练习' });
  expect(
    within(picker)
      .getAllByRole('group')
      .map((group) => group.getAttribute('label')),
  ).toEqual(['认和弦', '弹和弦', '查指法', '试听']);
  expect(within(picker).queryByRole('option', { name: '扒歌' })).toBeNull();
  choose('当前练习', 'diatonic');
  expect(screen.getByRole('table', { name: /C 大调/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: '挂留和弦', pressed: true })).toBeTruthy();
  expect(screen.queryByRole('option', { name: /挂留与解决/ })).toBeNull();
  expect(screen.queryByRole('button', { name: '挂留与解决' })).toBeNull();
  choose('当前练习', 'connection');
  expect((screen.getByRole('checkbox', { name: '加入挂留变化' }) as HTMLInputElement).checked).toBe(
    true,
  );
  expect(screen.getByRole('button', { name: '三和弦', pressed: true })).toBeTruthy();
  choose('当前练习', 'diatonic');
  choose('当前练习', 'recall');
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByRole('button', { name: '弹好了，核对指法' })).toBeTruthy();
});

it('opens chord listening inside the chord topic and restores it on a direct visit', async () => {
  const app = render(<App />);
  expect(screen.queryByRole('link', { name: '和弦试听' })).toBeNull();
  expect(screen.queryByRole('button', { name: '和弦试听' })).toBeNull();
  click('和弦');
  const navigation = screen.getByRole('navigation', { name: '和弦练习' });
  fireEvent.click(within(navigation).getByRole('button', { name: '和弦试听' }));
  expect(await screen.findByRole('region', { name: '自由拼接' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '和弦', pressed: true })).toBeTruthy();
  expect(screen.queryByRole('region', { name: '和弦进行清单' })).toBeNull();
  expect(new URLSearchParams(location.search).get('practice')).toBe('chord-listening');
  expect(new URLSearchParams(location.search).get('task')).toBe('listening');
  click('音程');
  click('和弦');
  expect(await screen.findByRole('region', { name: '自由拼接' })).toBeTruthy();
  app.unmount();
  history.replaceState(null, '', '/?practice=chord-listening&task=listening#practice');
  render(<App />);
  expect(await screen.findByRole('region', { name: '自由拼接' })).toBeTruthy();
});

it('explains missing folder access before offering workspace actions', async () => {
  vi.stubGlobal('showDirectoryPicker', undefined);
  vi.stubGlobal('isSecureContext', true);
  render(<App />);
  click('扒歌');
  const library = await screen.findByRole('region', { name: '歌曲库' });
  expect(within(library).getByText('当前浏览器暂不支持扒歌')).toBeTruthy();
  expect(within(library).getByText(/桌面版 Chrome 或 Edge/)).toBeTruthy();
  expect(within(library).queryByRole('button')).toBeNull();
});

it('opens transcription as its own topic and keeps the last chord task', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn());
  const app = render(<App />);
  click('和弦');
  click('指法参考');
  click('扒歌');
  const library = await screen.findByRole('region', { name: '歌曲库' });
  expect(screen.getByRole('heading', { name: '扒歌', level: 1 })).toBeTruthy();
  expect(screen.getByRole('button', { name: '扒歌', pressed: true })).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: '和弦练习' })).toBeNull();
  expect(within(library).getByRole('button', { name: '选择工作区' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: '扒歌工作区' })).toBeNull();
  expect(new URLSearchParams(location.search).get('practice')).toBe('transcription');
  expect(new URLSearchParams(location.search).has('task')).toBe(false);
  click('和弦');
  expect(screen.getByRole('button', { name: '指法参考', pressed: true })).toBeTruthy();
  click('扒歌');
  await screen.findByRole('region', { name: '歌曲库' });
  app.unmount();
  history.replaceState(null, '', '/');
  render(<App />);
  expect(await screen.findByRole('region', { name: '歌曲库' })).toBeTruthy();
});

it('lists saved transcription projects and opens one only when selected', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn());
  const project: transcriptionProjects.Project = {
    id: '练习曲',
    audioName: '练习曲.mp3',
    duration: 3,
    analysis: {
      mode: 'basic',
      meter: '4/4',
      beats: [
        { id: 1, time: 0.5, chord: 'Cmaj7' },
        { id: 2, time: 1, chord: 'iiø7' },
      ],
    },
    updatedAt: 1000,
  };
  const root = {
    name: '库',
    queryPermission: async () => 'granted',
  } as unknown as transcriptionProjects.Workspace;
  vi.stubGlobal('indexedDB', {});
  vi.spyOn(transcriptionProjects, 'workspaceHandle').mockResolvedValue(root);
  let finishScan!: () => void;
  const scan = new Promise<void>((resolve) => {
    finishScan = resolve;
  });
  const list = vi.spyOn(transcriptionProjects, 'listProjects').mockImplementation(async () => {
    await scan;
    return { projects: [project], skipped: 0 };
  });
  const loadSong = vi.spyOn(transcriptionProjects, 'loadSong').mockResolvedValue({
    project,
    directory: {} as FileSystemDirectoryHandle,
    audio: null as unknown as Blob,
  });
  const save = vi.spyOn(transcriptionProjects, 'saveProject').mockResolvedValue(undefined);
  history.replaceState(null, '', '/?practice=transcription');
  render(<App />);
  await waitFor(() => expect(list).toHaveBeenCalled());
  expect(screen.queryByText('建立你的歌曲库')).toBeNull();
  expect(screen.queryByText(/正在打开扒歌|正在检查工作区|正在读取歌曲/)).toBeNull();
  finishScan();
  const openSong = await screen.findByRole('button', { name: /^练习曲/ });
  expect(screen.getByRole('button', { name: '扒歌', pressed: true })).toBeTruthy();
  expect(new URLSearchParams(location.search).has('task')).toBe(false);
  expect(screen.queryByRole('region', { name: '扒歌工作区' })).toBeNull();
  expect(loadSong).not.toHaveBeenCalled();

  fireEvent.click(openSong);
  expect(screen.queryByText('正在读取歌曲…')).toBeNull();
  expect(screen.getByRole('button', { name: /^练习曲/ })).toBe(openSong);
  const workspace = await screen.findByRole('region', { name: '扒歌工作区' });
  expect(loadSong).toHaveBeenCalledWith(root, project.id);
  const transport = within(workspace).getByLabelText('播放控制');
  expect(
    within(transport).getByRole('button', { name: '正在读取歌曲…', busy: true }),
  ).toHaveProperty('disabled', true);
  expect(within(transport).getAllByRole('button')).toEqual([
    within(transport).getByRole('button', { name: '返回歌曲列表' }),
    within(transport).getByRole('button', { name: '正在读取歌曲…' }),
    within(transport).getByRole('button', { name: '显示调性' }),
    within(transport).getByRole('button', { name: '分轨' }),
  ]);
  expect(within(transport).getByRole('button', { name: '分轨' })).toHaveProperty('disabled', true);
  expect(within(workspace).queryByText('正在读取歌曲…')).toBeNull();
  expect(within(workspace).queryByRole('button', { name: '导出当前工程' })).toBeNull();
  const firstBeat = within(workspace).getByRole('textbox', { name: /第 1 拍和弦/ });
  const secondBeat = within(workspace).getByRole('textbox', { name: /第 2 拍和弦/ });
  expect(firstBeat).toHaveProperty('value', 'Cmaj7');
  act(() => firstBeat.focus());
  expect(firstBeat).toMatchObject({ selectionStart: 0, selectionEnd: 5 });
  expect(fireEvent.keyDown(firstBeat, { key: 'ArrowRight' })).toBe(true);
  expect(document.activeElement).toBe(firstBeat);
  expect(within(workspace).queryByText('✓ 已保存')).toBeNull();
  await userEvent.keyboard('Dm7');
  expect(save).not.toHaveBeenCalled();
  expect(await within(workspace).findByText('✓ 已保存')).toBeTruthy();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][1].analysis?.beats[0].chord).toBe('Dm7');
  expect(firstBeat).toHaveProperty('value', 'Dm7');
  for (const key of ['Enter', 'ArrowUp', 'ArrowDown']) {
    expect(fireEvent.keyDown(firstBeat, { key })).toBe(true);
    expect(document.activeElement).toBe(firstBeat);
  }
  await userEvent.tab();
  expect(document.activeElement).toBe(secondBeat);
  expect(secondBeat).toMatchObject({ selectionStart: 0, selectionEnd: 4 });
  expect(fireEvent.keyDown(secondBeat, { key: 'ArrowLeft' })).toBe(true);
  expect(document.activeElement).toBe(secondBeat);
  fireEvent.keyDown(secondBeat, { key: 'Delete' });
  expect(secondBeat).toHaveProperty('value', '');
  expect(save).toHaveBeenCalledTimes(1);
  save.mockRejectedValueOnce(new Error('write failed'));
  await userEvent.click(screen.getByRole('button', { name: '返回歌曲列表' }));
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][1].analysis?.beats[1].chord).toBe('');
  expect(await within(workspace).findByText('保存失败')).toBeTruthy();
  await userEvent.click(within(workspace).getByRole('button', { name: '重试' }));
  expect(save).toHaveBeenCalledTimes(3);
  expect(save.mock.calls[2][1].analysis).toEqual(save.mock.calls[1][1].analysis);
  await userEvent.click(screen.getByRole('button', { name: '返回歌曲列表' }));
  expect(screen.getByRole('button', { name: /^练习曲/ })).toBeTruthy();
  expect(screen.queryByRole('region', { name: '扒歌工作区' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /^练习曲/ }));
  const beat = await screen.findByRole('textbox', { name: /第 1 拍和弦/ });
  fireEvent.change(beat, { target: { value: 'G7' } });
  expect(save).toHaveBeenCalledTimes(3);
  click('音程');
  await act(async () => {});
  expect(save).toHaveBeenCalledTimes(4);
  expect(save.mock.calls[3][1].analysis?.beats[0].chord).toBe('G7');
});

it('seeks when pressing a beat while focusing only selects the input text', async () => {
  const user = userEvent.setup();
  const onSelectBeat = vi.fn();
  const onToggleDownbeat = vi.fn();
  const onDeleteBeat = vi.fn();
  const first = { id: 1, time: 0.5, chord: 'Cmaj7' };
  const second = { id: 2, time: 1, chord: 'Dm7' };
  render(
    <ScoreGrid
      measures={[{ number: 1, start: 0.5, beats: [first, second] }]}
      sections={[]}
      beatsPerMeasure={2}
      activeBeat={second.id}
      playing
      previewing={false}
      onSelectBeat={onSelectBeat}
      onToggleDownbeat={onToggleDownbeat}
      onDeleteBeat={onDeleteBeat}
      onSeek={vi.fn()}
      onChord={vi.fn()}
      onToggleSection={vi.fn()}
      onRenameSection={vi.fn()}
    />,
  );

  const input = screen.getByRole<HTMLInputElement>('textbox', { name: /第 1 拍和弦/ });
  await user.click(input);
  expect(onSelectBeat.mock.calls).toEqual([[first]]);
  input.setSelectionRange(2, 2);

  fireEvent.focusOut(input, { relatedTarget: null });
  fireEvent.blur(window);
  fireEvent.focus(window);
  fireEvent.focusIn(input, { relatedTarget: null });
  expect(document.activeElement).toBe(input);
  expect(onSelectBeat.mock.calls).toEqual([[first]]);
  expect(input).toMatchObject({ selectionStart: 0, selectionEnd: 5 });

  const nextInput = screen.getByRole('textbox', { name: /第 2 拍和弦/ });
  await user.tab();
  expect(document.activeElement).toBe(nextInput);
  expect(nextInput).toMatchObject({ selectionStart: 0, selectionEnd: 3 });
  expect(onSelectBeat.mock.calls).toEqual([[first]]);

  await user.click(nextInput);
  expect(onSelectBeat.mock.calls).toEqual([[first], [second]]);

  const trigger = screen.getByRole('button', { name: /第 2 拍操作/ });
  await user.click(trigger);
  const popover = document.getElementById(trigger.getAttribute('popovertarget')!)!;
  expect(popover.getAttribute('popover')).toBe('auto');
  expect(input.closest('.transcription-beat')?.hasAttribute('data-selected')).toBe(false);
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(within(popover).getByText('设该拍为重拍'));
  fireEvent.click(within(popover).getByText('删除该拍'));
  expect(onToggleDownbeat).toHaveBeenCalledExactlyOnceWith(second);
  expect(onDeleteBeat).toHaveBeenCalledExactlyOnceWith(second);
  expect(onSelectBeat.mock.calls).toEqual([[first], [second]]);
});

it('splits a score at a measure, names both sides, and merges without changing chords', async () => {
  const user = userEvent.setup();
  const initial: transcriptionProjects.Project = {
    id: 'section-test',
    audioName: '练习曲.wav',
    duration: 10,
    updatedAt: 0,
    analysis: {
      ...transcriptionProjects.EMPTY_BEAT_GRID,
      mode: 'basic',
      beats: Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        time: index / 2,
        chord: index === 4 ? 'Dm7' : '',
      })),
    },
  };
  function Workspace() {
    const [project, setProject] = useState(initial);
    return (
      <SongWorkspace
        song={{
          project,
          directory: {} as FileSystemDirectoryHandle,
          audio: null as unknown as Blob,
        }}
        onUpdate={(_, changes) => setProject((previous) => ({ ...previous, ...changes }))}
      />
    );
  }
  render(<Workspace />);

  const split = screen.getByRole('button', { name: '在第 2 小节前分段' });
  expect(split.textContent).toBe('分段');
  const secondMeasure = screen.getByRole('button', { name: '跳到第 2 小节' });
  await user.click(secondMeasure);
  expect(secondMeasure.parentElement?.getAttribute('data-current')).toBe('true');
  act(() => split.focus());
  await user.keyboard('{Enter}');
  const splitMeasure = screen.getByRole('button', { name: '跳到第 2 小节' });
  expect(document.activeElement).toBe(splitMeasure);
  expect(screen.queryByRole('button', { name: '在第 2 小节前分段' })).toBeNull();
  const first = screen.getByRole('textbox', { name: '第 1 小节的段落名称' });
  const second = screen.getByRole('textbox', { name: '第 2–3 小节的段落名称' });
  expect(first.closest('.transcription-section')?.contains(splitMeasure)).toBe(false);
  expect(second.closest('.transcription-section')?.contains(splitMeasure)).toBe(true);
  await user.type(first, '主歌{Enter}');
  await user.type(second, '副歌');
  await user.tab();
  expect(first).toHaveProperty('value', '主歌');
  expect(second).toHaveProperty('value', '副歌');
  await user.click(screen.getByRole('button', { name: '段落' }));
  const navigation = within(screen.getByRole('navigation', { name: '段落导航' }));
  expect(navigation.getByRole('button', { name: '主歌' })).toBeTruthy();
  expect(navigation.getByRole('button', { name: '副歌' })).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '将第 2–3 小节与上一段合并' }));
  expect(screen.queryByRole('navigation', { name: '段落导航' })).toBeNull();
  expect(screen.queryByRole('button', { name: '段落' })).toBeNull();
  expect(screen.getByRole('button', { name: '在第 2 小节前分段' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: '第 1–3 小节的段落名称' })).toHaveProperty(
    'value',
    '主歌',
  );
  expect(screen.getByRole('textbox', { name: '第 2 小节第 1 拍和弦' })).toHaveProperty(
    'value',
    'Dm7',
  );
});

it('jumps the score and playback to a section from the section picker', async () => {
  const user = userEvent.setup();
  const onSeek = vi.fn();
  const props = {
    measures: [0.5, 2, 4].map((time, index) => ({
      number: index + 1,
      start: time,
      beats: [{ id: index + 1, time, chord: '' }],
    })),
    sections: [
      { time: 2, name: '' },
      { time: 4, name: '尾奏' },
    ],
    activeBeat: null,
    playing: false,
    previewing: false,
    onSelectBeat: vi.fn(),
    onToggleDownbeat: vi.fn(),
    onDeleteBeat: vi.fn(),
    onSeek,
    onChord: vi.fn(),
    onToggleSection: vi.fn(),
    onRenameSection: vi.fn(),
  };
  const { container, rerender } = render(<ScoreGrid {...props} />);
  const trigger = screen.getByRole('button', { name: '段落' });
  expect(screen.queryByRole('navigation', { name: '段落导航' })).toBeNull();
  await user.hover(trigger);
  const navigation = await screen.findByRole('navigation', { name: '段落导航' });
  expect(navigation.textContent).not.toContain('小节');
  const first = within(navigation).getByRole('button', { name: '第 1 段' });
  const last = within(navigation).getByRole('button', { name: '尾奏' });
  const viewport = container.querySelector<HTMLElement>('.transcription-grid-scroll')!;
  const section = container.querySelector('[data-section-start="2"]')!;
  expect(viewport.contains(navigation)).toBe(false);
  expect(first.getAttribute('aria-current')).toBe('location');
  viewport.scrollTop = 40;
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 200));
  vi.spyOn(section, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 260, 300, 100));

  await user.click(last);
  expect(viewport.scrollTop).toBe(200);
  expect(onSeek).toHaveBeenCalledExactlyOnceWith(4);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
  await user.keyboard('{Enter}');
  const lastAgain = screen.getByRole('button', { name: '尾奏' });
  const second = screen.getByRole('button', { name: '第 2 段' });
  expect(lastAgain.getAttribute('aria-current')).toBe('location');

  rerender(<ScoreGrid {...props} activeBeat={2} playing />);
  expect(second.getAttribute('aria-current')).toBe('location');
  expect(lastAgain.hasAttribute('aria-current')).toBe(false);
  await user.keyboard('{Escape}');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

it('keeps the playing measure below its sticky section title', () => {
  const beat = { id: 1, time: 0.5, chord: '' };
  const props = {
    measures: [{ number: 1, start: beat.time, beats: [beat] }],
    sections: [{ time: 0, name: '主歌' }],
    activeBeat: beat.id,
    previewing: false,
    onSelectBeat: vi.fn(),
    onToggleDownbeat: vi.fn(),
    onDeleteBeat: vi.fn(),
    onSeek: vi.fn(),
    onChord: vi.fn(),
    onToggleSection: vi.fn(),
    onRenameSection: vi.fn(),
  };
  const { container, rerender } = render(<ScoreGrid {...props} playing={false} />);
  const viewport = container.querySelector<HTMLElement>('.transcription-grid-scroll')!;
  const title = container.querySelector('.transcription-section-head')!;
  const measure = container.querySelector('.transcription-measure')!;
  viewport.scrollTop = 60;
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 200));
  vi.spyOn(title, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 27));
  vi.spyOn(measure, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 116, 300, 90));

  rerender(<ScoreGrid {...props} playing />);
  expect(viewport.scrollTop).toBe(41);
});

it('seeks by measure, uses Space for playback, and replaces the score only when applying a preview', async () => {
  const user = userEvent.setup();
  const seek = vi.fn();
  const toggle = vi.fn();
  const onUpdate = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const beat = new Float32Array(76).fill(-5);
  beat[25] = beat[50] = 2;
  vi.spyOn(beatAnalysis, 'analyzeEnhancedBeats').mockResolvedValue({
    beat,
    downbeat: new Float32Array(76).fill(-5),
  });
  vi.spyOn(transcriptionPlayback, 'usePlayback').mockReturnValue({
    playFrom: vi.fn(),
    controls: {
      listening: initialListening,
      adjust: vi.fn(),
      separation: { phase: 'idle', message: '' },
      separate: vi.fn(),
      cancelSeparation: vi.fn(),
    },
    decoded: {} as AudioBuffer,
    duration: 3,
    time: 0,
    playing: false,
    loadError: '',
    playError: '',
    seek,
    toggle,
  });
  render(
    <SongWorkspace
      song={{
        directory: {} as FileSystemDirectoryHandle,
        audio: new Blob(['audio']),
        project: {
          id: 'measure-shortcut',
          sections: [{ time: 1.5, name: '副歌' }],
          audioName: '练习曲.mp3',
          duration: 3,
          analysis: {
            mode: 'basic',
            meter: '2/4',
            beats: [
              { id: 1, time: 0.5, chord: 'Cmaj7' },
              { id: 2, time: 1, chord: '' },
              { id: 3, time: 1.5, chord: '' },
            ],
          },
          updatedAt: 1000,
        },
      }}
      onUpdate={onUpdate}
    />,
  );

  const tools = within(screen.getByLabelText('歌曲工具'));
  const picker = tools.getByRole('button', { name: '段落' });
  await user.click(picker);
  expect(tools.getByRole('navigation', { name: '段落导航' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '歌词' })).toBeNull();
  await user.click(screen.getByRole('button', { name: '旋律谱' }));
  expect(tools.queryByRole('button', { name: '段落' })).toBeNull();
  const header = within(screen.getByLabelText('歌曲工具'));
  expect(header.getByRole('button', { name: '歌词' })).toBeTruthy();
  expect(header.queryByRole('button', { name: '节拍' })).toBeNull();
  expect(header.queryByRole('button', { name: '更多工具' })).toBeNull();
  expect(screen.getByRole('button', { name: '搜索歌词' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: '和弦谱' }));
  expect(screen.queryByRole('button', { name: '歌词' })).toBeNull();
  expect(onUpdate).not.toHaveBeenCalled();

  const heading = screen.getByRole('button', { name: '跳到第 1 小节' });
  await user.click(heading);
  expect(document.activeElement).toBe(heading);
  expect(seek.mock.calls).toEqual([[0.5]]);
  expect(toggle).not.toHaveBeenCalled();

  await user.keyboard('  ');
  expect(toggle).toHaveBeenCalledTimes(2);
  expect(seek.mock.calls).toEqual([[0.5]]);

  await user.keyboard('{Enter}');
  expect(seek.mock.calls).toEqual([[0.5]]);
  expect(toggle).toHaveBeenCalledTimes(2);

  const nextHeading = screen.getByRole('button', { name: '跳到第 2 小节' });
  await user.keyboard('{Shift>}');
  await user.click(nextHeading);
  await user.keyboard('{/Shift}');
  expect(seek.mock.calls).toEqual([[0.5], [1.5]]);
  expect(screen.queryByRole('button', { name: /扩选|循环所选/ })).toBeNull();

  const transport = within(screen.getByLabelText('播放控制'));
  const calibration = screen.getByRole('button', { name: '节拍' });
  expect(screen.queryByRole('heading', { name: '和弦谱' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: '拍号' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'AI智能识别' })).toBeNull();
  expect(screen.queryByRole('button', { name: '快速识别' })).toBeNull();
  act(() => calibration.focus());
  await user.keyboard(' ');
  expect(calibration.getAttribute('aria-expanded')).toBe('true');
  expect(toggle).toHaveBeenCalledTimes(2);

  expect(screen.getByText(/当前：快速识别/)).toBeTruthy();

  const panel = within(screen.getByRole('region', { name: '节拍' }));
  expect(panel.queryByRole('combobox', { name: '拍号' })).toBeNull();
  expect(panel.queryByRole('button', { name: '减半' })).toBeNull();
  expect(panel.getByRole('button', { name: '快速识别' })).toBeTruthy();
  const enhanced = panel.getByRole('button', { name: 'AI智能识别' });
  expect(await within(enhanced).findByText('首次使用需下载约 220 MB 的模型。')).toBeTruthy();
  await user.click(panel.getByRole('button', { name: 'AI智能识别' }));
  await user.click(await panel.findByRole('button', { name: '取消' }));
  expect(onUpdate).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox', { name: '第 1 小节第 1 拍和弦' })).toHaveProperty(
    'value',
    'Cmaj7',
  );

  await user.click(panel.getByRole('button', { name: 'AI智能识别' }));
  const apply = await panel.findByRole('button', { name: '使用此结果' });
  expect(panel.getByText('AI智能识别完成')).toBeTruthy();
  expect(panel.queryByRole('slider')).toBeNull();
  await user.click(panel.getByRole('button', { name: '调整节拍' }));
  expect(panel.getAllByRole('slider')).toHaveLength(2);
  expect(panel.queryByRole('combobox', { name: '拍号' })).toBeNull();
  expect(panel.queryByRole('button', { name: '减半' })).toBeNull();
  expect(panel.getByText(/清除已填和弦/)).toBeTruthy();
  expect(onUpdate).not.toHaveBeenCalled();
  await user.click(apply);
  expect(confirm).not.toHaveBeenCalled();
  expect(calibration.getAttribute('aria-expanded')).toBe('false');
  expect(onUpdate).toHaveBeenCalledExactlyOnceWith('measure-shortcut', {
    analysis: {
      mode: 'enhanced',
      meter: '2/4',
      beats: [
        { id: 1, time: 0.5, chord: '' },
        { id: 2, time: 1, chord: '' },
      ],
      downbeatIds: undefined,
      fixedMeasureGrouping: false,
    },
  });

  const progress = transport.getByRole('slider', { name: '播放进度' });
  fireEvent.change(progress, { target: { value: '2.2' } });
  expect(seek).toHaveBeenLastCalledWith(2.2);
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }) });
  expect(screen.queryByText(/181 MB/)).toBeNull();
  await user.click(within(screen.getByLabelText('播放控制')).getByRole('button', { name: '分轨' }));
  expect(await screen.findByText(/181 MB/)).toBeTruthy();
  await user.click(within(screen.getByLabelText('播放控制')).getByRole('button', { name: '分轨' }));
  expect(screen.queryByText(/181 MB/)).toBeNull();
});

it.each([false, true])(
  'keeps the draft when the beat popover closes and saves only on apply (compact: %s)',
  async (compact) => {
    vi.stubGlobal('matchMedia', () => ({
      matches: compact,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    let finish!: (beats: number[]) => void;
    const pending = new Promise<number[]>((resolve) => {
      finish = resolve;
    });
    vi.spyOn(beatAnalysis, 'analyzeBeats')
      .mockResolvedValueOnce([0.2])
      .mockReturnValueOnce(pending)
      .mockResolvedValue([0.2, 0.7, 1.2, 1.7, 2.2]);
    const adjust = vi.fn();
    vi.spyOn(transcriptionPlayback, 'usePlayback').mockReturnValue({
      playFrom: vi.fn(),
      controls: {
        listening: { ...initialListening, mode: 'mix' },
        adjust,
        separation: { phase: 'ready', message: '' },
        separate: vi.fn(),
        cancelSeparation: vi.fn(),
      },
      decoded: {} as AudioBuffer,
      duration: 3,
      time: 0,
      playing: false,
      loadError: '',
      playError: '',
      seek: vi.fn(),
      toggle: vi.fn(),
    });
    render(
      <SongWorkspace
        song={{
          directory: {} as FileSystemDirectoryHandle,
          audio: new Blob(['audio']),
          project: {
            id: 'enhanced-song',
            lyrics: { label: '测试', lrc: '[00:00]练习', shift: 0 },
            audioName: '练习曲.mp3',
            duration: 3,
            analysis: {
              mode: 'enhanced',
              meter: '3/4',
              beats: [
                { id: 1, time: 0.5, chord: 'Cmaj7' },
                { id: 2, time: 1, chord: '' },
              ],
              downbeatIds: [2],
            },
            updatedAt: 1000,
          },
        }}
        onUpdate={onUpdate}
      />,
    );

    const header = within(screen.getByLabelText('歌曲工具'));
    await user.click(header.getByRole('button', { name: '旋律谱' }));
    await user.click(header.getByRole('button', { name: '微调' }));
    expect(screen.getByLabelText('起点提前 0.1 秒')).toBeTruthy();
    await user.click(header.getByRole('button', { name: '记谱' }));
    expect(screen.getByLabelText('简谱输入')).toBeTruthy();
    await user.click(header.getByRole('button', { name: '完成' }));
    await user.click(header.getByRole('button', { name: '歌词' }));
    expect(screen.getByRole('button', { name: '搜索歌词' })).toBeTruthy();
    await user.click(header.getByRole('button', { name: '和弦谱' }));
    expect(header.queryByRole('button', { name: '歌词' })).toBeNull();
    expect(screen.queryByRole('button', { name: '更多工具' })).toBeNull();
    expect(screen.getByLabelText('贝斯音量')).toBeTruthy();
    await user.click(
      within(screen.getByLabelText('播放控制')).getByRole('button', { name: '混音' }),
    );
    expect(screen.queryByLabelText('贝斯音量')).toBeNull();
    expect(adjust).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '切回原曲' })).toBeNull();
    const mixer = within(screen.getByLabelText('播放控制')).getByRole('button', { name: '混音' });
    await user.click(mixer.querySelector('svg')!);
    expect(screen.getByLabelText('贝斯音量')).toBeTruthy();
    await user.click(mixer);
    expect(adjust).not.toHaveBeenCalled();
    expect(
      within(screen.getByLabelText('播放控制'))
        .getByRole('button', { name: '混音' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    const trigger = screen.getByRole('button', { name: '节拍' });
    await user.click(trigger);
    let panel = within(screen.getByRole('region', { name: '节拍' }));
    const button = () => panel.getByRole('button', { name: '快速识别' });
    await user.click(button());
    expect(await panel.findByText('快速识别未找到可用拍点。')).toBeTruthy();
    expect(screen.getByDisplayValue('Cmaj7')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();

    await user.click(button());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: '节拍' })).toBeNull();
    await act(async () => finish([0.2, 0.7]));
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    panel = within(screen.getByRole('region', { name: '节拍' }));
    expect(panel.getByText('快速识别完成')).toBeTruthy();
    expect(panel.getByRole('button', { name: '使用此结果' })).toBeTruthy();
    expect(panel.getByText(/清除已填和弦/)).toBeTruthy();
    await user.click(panel.getByRole('button', { name: '调整节拍' }));
    expect(panel.getByRole('combobox', { name: '拍号' })).toBeTruthy();
    await user.click(panel.getByRole('button', { name: '取消' }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Cmaj7')).toHaveProperty('readOnly', false);
    await user.click(button());
    expect(await panel.findByText('快速识别完成')).toBeTruthy();
    expect(panel.getByText(/播放歌曲/)).toBeTruthy();
    expect(panel.queryByRole('combobox')).toBeNull();
    const adjustBeats = () => panel.getByRole('button', { name: '调整节拍' });
    await user.click(adjustBeats());
    const halve = () => panel.getByRole('button', { name: '减半' });
    await user.click(halve());
    expect(panel.queryByText(/共 \d+ 拍/)).toBeNull();
    await user.selectOptions(panel.getByRole('combobox', { name: '拍号' }), '6/8');
    await user.click(panel.getByRole('button', { name: '取消' }));
    expect(panel.queryByRole('combobox', { name: '拍号' })).toBeNull();
    expect(panel.queryByRole('button', { name: '减半' })).toBeNull();
    expect(screen.getByDisplayValue('Cmaj7')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
    await user.click(button());
    await panel.findByText('快速识别完成');
    expect(adjustBeats().getAttribute('aria-expanded')).toBe('false');
    await user.click(adjustBeats());
    const meter = await panel.findByRole('combobox', { name: '拍号' });
    expect(meter).toHaveProperty('value', '3/4');
    expect(halve().getAttribute('aria-pressed')).toBe('false');
    await user.click(halve());
    expect(panel.queryByRole('combobox', { name: '保留拍点' })).toBeNull();
    await user.selectOptions(meter, '5/4');
    await user.click(adjustBeats());
    expect(panel.queryByRole('combobox')).toBeNull();
    await user.click(adjustBeats());

    await user.click(screen.getByRole('button', { name: '播放' }));
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Escape}');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(halve().getAttribute('aria-pressed')).toBe('true');
    expect(meter).toHaveProperty('value', '5/4');
    await user.click(adjustBeats());
    expect(panel.getByText(/清除已填和弦/)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
    await user.click(panel.getByRole('button', { name: '使用此结果' }));
    expect(screen.queryByRole('region', { name: '节拍' })).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith('enhanced-song', {
      analysis: {
        mode: 'basic',
        meter: '5/4',
        beats: [
          { id: 1, time: 0.2, chord: '' },
          { id: 3, time: 1.2, chord: '' },
          { id: 5, time: 2.2, chord: '' },
        ],
      },
    });
  },
);

it('shares changed keys and voicings between reference, recall and connections', () => {
  render(<App />);
  click('和弦');
  click('指法参考');
  choose('练习调性', 'G');
  choose('练习使用的按法', '5');
  click('看题按弦');
  expect((screen.getByRole('combobox', { name: '练习调性' }) as HTMLSelectElement).value).toBe('G');
  click('和弦连接');
  expect((screen.getByRole('combobox', { name: '连接调性' }) as HTMLSelectElement).value).toBe('G');
  choose('连接调性', 'D');
  fireEvent.click(screen.getByText(/查看本轮指法/, { selector: 'summary' }));
  choose('D 本轮按法', '5');
  click('指法参考');
  expect((screen.getByRole('combobox', { name: '练习调性' }) as HTMLSelectElement).value).toBe('D');
  expect(readGuitarProgress().overrides.G?.[1]).toBe(5);
  expect(readGuitarProgress().overrides.D?.[1]).toBe(5);
  expect(readConnectionProgress('triad').settings.key).toBe('D');
});

it('stops playback when selecting another task', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  history.replaceState(null, '', '/?practice=chord-connection');
  render(<App />);
  click('开始节拍');
  expect(screen.getByRole('button', { name: '停止节拍' })).toBeTruthy();
  click('看题按弦');
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.queryByRole('button', { name: '停止节拍' })).toBeNull();
  click('和弦连接');
  expect(screen.getByRole('button', { name: '开始节拍' })).toBeTruthy();
});

it('continues suspended recall after a round and permits changing groups immediately', () => {
  history.replaceState(null, '', '/?practice=guitar-sus-chords&task=recall');
  render(<App />);
  for (let i = 0; i < 20; i++) {
    click('弹好了，核对指法');
    click('下一题');
  }
  expect(screen.getByText('本轮已练 0 / 20 次切换')).toBeTruthy();
  choose('开放指法组', 'A');
  expect(screen.getByRole('button', { name: '看题按弦', pressed: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: '弹好了，核对指法' })).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
  expect(readConnectionProgress('sus').settings.key).toBe('A');
});

it('honours an explicit practice link over the saved task and preserves existing records', () => {
  const records = { total: 7, correct: 6, time: 12000, history: [], mistakes: [] };
  const guitar = { key: 'G', attempts: [], overrides: { G: { 1: 5 } } };
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(records));
  localStorage.setItem(GUITAR_PROGRESS_KEY, JSON.stringify(guitar));
  localStorage.setItem(
    CHORD_NAVIGATION_KEY,
    JSON.stringify({ mode: 'guitar-chords', task: 'recall' }),
  );
  history.replaceState(null, '', '/?practice=chord-connection&task=connection');
  render(<App />);
  expect(screen.getByRole('button', { name: '和弦连接', pressed: true })).toBeTruthy();
  expect(screen.getByLabelText('本轮进行').textContent?.split(' → ')).toHaveLength(4);
  expect(readGuitarProgress()).toEqual(guitar);
  expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)!).total).toBe(7);
});
