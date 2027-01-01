import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { LyricsPanel, parseLrc } from '../src/features/chordTranscription/LyricsPanel';
afterEach(() => {
  vi.unstubAllGlobals();
});
it('sorts repeated timestamps and applies the LRC offset', () => {
  expect(parseLrc('[offset:100]\n[00:03.10][00:01.100]甲')).toEqual([
    { time: 1, text: '甲' },
    { time: 3, text: '甲' },
  ]);
});
function setup() {
  const save = vi.fn(),
    seek = vi.fn();
  render(<LyricsPanel name="甲 - 乙" time={3} duration={90} save={save} seek={seek} />);
  fireEvent.click(screen.getByRole('button', { name: '同步歌词' }));
  fireEvent.click(screen.getByText('搜索歌词'));
  return { save, seek };
}
it('previews multiple matches without saving until confirmed', async () => {
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [
      { id: 1, trackName: '远', duration: 120, syncedLyrics: '[00:01]乙' },
      { id: 2, trackName: '近', duration: 90, syncedLyrics: '[00:02]甲' },
      { id: 3, trackName: '无', duration: 90, syncedLyrics: null },
    ],
  });
  vi.stubGlobal('fetch', fetch);
  const { save, seek } = setup();
  const near = await screen.findByText('近');
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('q')).toBe('甲 乙');
  expect(screen.queryByText('无')).toBeNull();
  fireEvent.click(near);
  expect(screen.getByText('甲').getAttribute('aria-current')).toBe('time');
  fireEvent.click(screen.getByText('取消预览'));
  expect(screen.queryByText('甲')).toBeNull();
  fireEvent.click(screen.getByText('远'));
  fireEvent.click(screen.getByText('延后 0.1 秒'));
  fireEvent.click(screen.getByText('乙'));
  expect(seek).toHaveBeenCalledWith(1.1);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('采用此版'));
  expect(save).toHaveBeenCalledWith({ label: '远', lrc: '[00:01]乙', shift: 100 });
});
it('reports network failure', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Error()));
  setup();
  await screen.findByText(/暂时无法搜索/);
});

it('simplifies Chinese previews locally while preserving the original LRC and timing', async () => {
  const lrc = '[00:02.50]這裡有音樂';
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: 9, trackName: '测试', duration: 90, syncedLyrics: lrc }],
    }),
  );
  const { save, seek } = setup();
  fireEvent.click(await screen.findByText('测试'));
  const line = await screen.findByText('这里有音乐');
  expect(line.getAttribute('aria-current')).toBe('time');
  fireEvent.click(line);
  expect(seek).toHaveBeenCalledWith(2.5);
  fireEvent.change(screen.getByLabelText('歌词显示'), { target: { value: 'original' } });
  expect(screen.getByText('這裡有音樂').getAttribute('aria-current')).toBe('time');
  fireEvent.change(screen.getByLabelText('歌词显示'), { target: { value: 'cn' } });
  fireEvent.click(screen.getByText('采用此版'));
  expect(save).toHaveBeenCalledWith({ label: '测试', lrc, shift: 0 });
});
it('also simplifies previously saved lyrics without searching', async () => {
  render(
    <LyricsPanel
      name="测试"
      time={1}
      duration={60}
      saved={{ label: '已有', lrc: '[00:00]聽見聲音', shift: 0 }}
      save={vi.fn()}
      seek={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText(/同步歌词/));
  await screen.findByText('听见声音');
});

it('selects only the clicked record when four versions share the same LRC', async () => {
  const lrc = '[00:01]甲';
  const rows = [1, 2, 3, 4].map((id) => ({
    id,
    trackName: '版本' + id,
    duration: 90,
    syncedLyrics: lrc,
  }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => rows }));
  const { save } = setup();
  const second = await screen.findByRole('button', { name: /版本2/ });
  fireEvent.click(second);
  expect(screen.getAllByRole('button', { pressed: true })).toEqual([second]);
  const fourth = screen.getByRole('button', { name: /版本4/ });
  fireEvent.click(fourth);
  fireEvent.click(screen.getByText('提前 0.1 秒'));
  expect(screen.getAllByRole('button', { pressed: true })).toEqual([fourth]);
  fireEvent.click(screen.getByText('采用此版'));
  expect(save).toHaveBeenCalledWith({ label: '版本4', lrc, shift: -100 });
});

it('plays a clicked lyric directly and allows timing edits without loop controls', async () => {
  const saved = { label: '示例', lrc: '[00:01]甲\n[00:03]乙\n[00:06]丙', shift: 100 };
  const practice = {
    toggle: vi.fn(),
    playFrom: vi.fn(),
    seek: vi.fn(),
    playing: false,
  };
  const save = vi.fn();
  const view = render(
    <LyricsPanel
      name="示例"
      time={3.2}
      duration={9}
      saved={saved}
      save={save}
      seek={practice.seek}
      practice={practice}
    />,
  );
  fireEvent.click(screen.getByText('微调'));
  fireEvent.click(screen.getByLabelText('起点提前 0.1 秒'));
  expect(save).toHaveBeenCalledWith({ ...saved, timings: { 1: 2.9 } });
  expect(screen.queryByRole('button', { name: /上一句|下一句|选多句|单句循环/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /0:01.*甲/ }));
  expect(practice.playFrom).toHaveBeenLastCalledWith(1.1);
  view.unmount();
});

it('keeps per-character notes through timing and script changes and switching lines', async () => {
  const { useState } = await import('react');
  const practice = {
    seek: vi.fn(),
    toggle: vi.fn(),
    playFrom: vi.fn(),
    playing: false,
  };
  const saved = { label: '示例', lrc: '[00:00]雲，天空\n[00:04]樹林', shift: 0 };
  const save = vi.fn();
  function Workspace() {
    const [lyrics, setLyrics] = useState(saved);
    return (
      <LyricsPanel
        name="示例"
        practice={practice}
        time={1}
        duration={9}
        seek={practice.seek}
        saved={lyrics}
        save={(next) => {
          save(next);
          setLyrics(next);
        }}
      />
    );
  }
  render(<Workspace />);
  await screen.findAllByText('云，天空');
  fireEvent.click(screen.getByText('记谱'));
  const panel = screen.getByRole('group', { name: '简谱输入' });
  const press = (key: string) => fireEvent.keyDown(panel, { key });
  press('3');
  fireEvent.keyDown(panel, { key: '%', code: 'Digit5', shiftKey: true });
  press('ArrowUp');
  press('0');
  press('2');
  press('Backspace');
  press('6');
  press('ArrowDown');
  const notes = { 0: ["35'", '', '6,'] };
  expect(save).toHaveBeenLastCalledWith({ ...saved, notes });
  press(' ');
  expect(practice.toggle).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: /0:04.*树林/ }));
  expect(practice.playFrom).toHaveBeenCalledWith(4);
  fireEvent.click(screen.getByRole('button', { name: '1' }));
  expect(save).toHaveBeenLastCalledWith({ ...saved, notes: { ...notes, 1: ['1'] } });
  fireEvent.click(screen.getByText('完成'));
  fireEvent.click(screen.getByText('歌词'));
  fireEvent.change(screen.getByLabelText('歌词显示'), { target: { value: 'original' } });
  fireEvent.click(screen.getByText('延后 0.1 秒'));
  fireEvent.click(screen.getByText('采用此版'));
  expect(save).toHaveBeenLastCalledWith({ ...saved, shift: 100, notes: { ...notes, 1: ['1'] } });
  await screen.findByText('雲');
});

it('auditions clicked cells and arrow destinations without editing or playing the song', async () => {
  const { NoteEntry } = await import('../src/features/chordTranscription/NoteEntry');
  const sound = {
    enabled: true,
    failed: false,
    playNote: vi.fn(),
    previewCell: vi.fn(),
    toggleSound: vi.fn(),
    stop: vi.fn(),
  };
  const change = vi.fn(),
    replay = vi.fn();
  render(
    <NoteEntry
      text="甲，乙丙"
      notes={["2'", '35,', '']}
      hasKey
      sound={sound}
      change={change}
      replay={replay}
      toggle={vi.fn()}
      close={vi.fn()}
    />,
  );
  const first = screen.getByLabelText('甲，第1格');
  fireEvent.click(first);
  fireEvent.click(first);
  const panel = screen.getByRole('group', { name: '简谱输入' });
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowLeft'])
    fireEvent.keyDown(panel, { key });
  expect(sound.previewCell.mock.calls.flat()).toEqual(["2'", "2'", '35,', '', '35,']);
  expect(screen.getByLabelText('乙，第2格').getAttribute('aria-pressed')).toBe('true');
  expect(change).not.toHaveBeenCalled();
  expect(replay).not.toHaveBeenCalled();
});
