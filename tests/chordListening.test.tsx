import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import ChordListening from '../src/features/chordListening/ChordListening';
import { LISTENING_KEYS, resolveChords } from '../src/features/chordListening/harmony';
import type { ChordStep } from '../src/features/chordListening/harmony';
import {
  addSavedProgression,
  readSavedProgressions,
} from '../src/features/chordListening/savedProgressions';
import { midi, name } from '../src/lib/theory';

const { play } = vi.hoisted(() => ({ play: vi.fn() }));
vi.mock('../src/features/chordListening/useChordPlayback', () => ({
  useChordPlayback: () => ({ playback: null, play, stop: vi.fn() }),
}));

const dialogShim = typeof HTMLDialogElement.prototype.showModal !== 'function';
beforeAll(() => {
  if (!dialogShim) return;
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterAll(() => {
  if (!dialogShim) return;
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

describe('chord listening', () => {
  it('transposes a minor cadence and preserves the intervals of explicit extensions across every tonic', () => {
    const cadence: ChordStep[] = [
      { degree: 2, quality: 'm7b5' },
      { degree: 5, quality: '7' },
      { degree: 1, quality: 'mMaj7' },
    ];
    expect(resolveChords('A', 'minor', cadence).map((chord) => chord.symbol)).toEqual([
      'Bm7♭5',
      'E7',
      'Am(maj7)',
    ]);
    expect(resolveChords('C', 'minor', cadence)[1].tones.map((note) => name(note, false))).toEqual([
      'G',
      'B',
      'D',
      'F',
    ]);
    for (const mode of ['major', 'minor'] as const) {
      const roots = LISTENING_KEYS[mode].map(([key]) => {
        const [chord] = resolveChords(key, mode, [{ degree: 1, quality: 'maj9' }]);
        const root = midi(chord.tones[0]);
        expect(chord.tones.map((note) => midi(note) - root)).toEqual([0, 4, 7, 11, 14]);
        return root % 12;
      });
      expect(new Set(roots).size).toBe(12);
    }
  });

  it('adds, replaces and reorders mixed qualities while retaining the steps after transposition and reload', async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    const { unmount } = render(<ChordListening notify={notify} />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByLabelText('每个和弦的拍数')).toBeNull();
    const replaceF = () => screen.getByRole('button', { name: '用 4 级 Fsus4 替换选中和弦' });
    await user.selectOptions(screen.getByLabelText('单个和弦类型'), 'sus4');
    expect(replaceF().hasAttribute('disabled')).toBe(true);
    await user.selectOptions(screen.getByLabelText('单个和弦类型'), 'seventh');
    await user.click(screen.getByRole('button', { name: '加入 2 级 Dm7' }));
    await user.click(screen.getByRole('button', { name: '加入 5 级 G7' }));
    await user.click(screen.getByRole('button', { name: '加入 1 级 Cmaj7' }));
    await user.click(screen.getByRole('button', { name: '加入 6 级 Am7' }));
    await user.selectOptions(screen.getByLabelText('单个和弦类型'), 'sus4');
    await user.click(screen.getByRole('button', { name: '试听 4 级 Fsus4' }));
    expect(play).toHaveBeenLastCalledWith(
      'degree-4',
      [expect.objectContaining({ symbol: 'Fsus4' })],
      1.15,
    );
    await user.click(screen.getByRole('button', { name: '第 4 个和弦 Am7' }));
    await user.click(replaceF());
    expect(screen.getByRole('button', { name: '第 4 个和弦 Fsus4', pressed: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^第 5 个和弦/ })).toBeNull();
    screen.getByRole('button', { name: '第 4 个和弦 Fsus4' }).focus();
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '第 3 个和弦 Fsus4' }));
    await user.selectOptions(screen.getByLabelText('调性'), 'major:D♭');
    const composer = screen.getByRole('region', { name: '自由拼接' });
    const steps = ['E♭m7', 'A♭7', 'G♭sus4', 'D♭maj7'];
    const labels = steps.map((symbol, index) => `第 ${index + 1} 个和弦 ${symbol}`);
    for (const label of labels)
      expect(within(composer).getByRole('button', { name: label })).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: '循环' }));
    await user.click(screen.getByRole('button', { name: '播放拼接' }));
    const resolvedSteps = steps.map((symbol) => expect.objectContaining({ symbol }));
    expect(play).toHaveBeenLastCalledWith('composer', resolvedSteps, 120 / 90, {
      loop: true,
    });
    unmount();
    render(<ChordListening notify={notify} />);
    for (const label of labels) expect(screen.getByRole('button', { name: label })).toBeTruthy();
  });

  it('deletes a chord directly and keeps the selection on the same chord', async () => {
    const user = userEvent.setup();
    render(<ChordListening notify={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: '加入 1 级 C' }));
    await user.click(screen.getByRole('button', { name: '加入 5 级 G' }));
    await user.hover(screen.getByRole('button', { name: '第 1 个和弦 C' }));
    await user.click(screen.getByRole('button', { name: '删除第 1 个和弦 C' }));
    expect(screen.queryByRole('button', { name: '删除第 1 个和弦 C' })).toBeNull();
    const remaining = screen.getByRole('button', { name: '第 1 个和弦 G', pressed: true });
    expect(document.activeElement).toBe(remaining);
    await user.keyboard('{Delete}');
    expect(screen.getByText('点下方的「＋」加入和弦。')).toBeTruthy();
  });

  it('auditions saved snapshots, saves a loaded variation separately, and deletes only the chosen entry', async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    const { unmount } = render(<ChordListening notify={notify} />);
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    const drawer = () => screen.getByRole('dialog', { name: '我的进行' });
    expect(within(drawer()).getByText(/保存这条/)).toBeTruthy();
    await user.click(within(drawer()).getByRole('button', { name: '关闭' }));

    for (const label of ['1 级 C', '5 级 G', '6 级 Am', '4 级 F']) {
      await user.click(screen.getByRole('button', { name: `加入 ${label}` }));
    }
    await user.click(screen.getByRole('button', { name: '保存这条' }));
    let form = screen.getByRole('dialog', { name: '保存进行' });
    const field = () => within(form).getByRole('textbox', { name: '进行名称' });
    expect(field()).toHaveProperty('value', 'I–V–vi–IV');
    await user.clear(field());
    await user.type(field(), 'G 之后拐去 Am');
    await user.click(within(form).getByRole('button', { name: '保存' }));

    await user.click(screen.getByRole('button', { name: '清空' }));
    await user.click(screen.getByRole('button', { name: '加入 2 级 Dm' }));
    await user.click(screen.getByRole('button', { name: '保存这条' }));
    form = screen.getByRole('dialog', { name: '保存进行' });
    await user.clear(field());
    await user.click(within(form).getByRole('button', { name: '保存' }));
    unmount();

    const reloaded = render(<ChordListening notify={notify} />);
    await user.selectOptions(screen.getByLabelText('调性'), 'major:D');
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    expect(within(drawer()).getByText('ii')).toBeTruthy();
    await user.click(within(drawer()).getByRole('button', { name: '试听 G 之后拐去 Am' }));
    expect(play).toHaveBeenLastCalledWith(
      expect.stringMatching(/^saved:/),
      ['D', 'A', 'Bm', 'G'].map((symbol) => expect.objectContaining({ symbol })),
      120 / 90,
      { loop: false },
    );
    await user.click(within(drawer()).getByRole('button', { name: '关闭' }));
    expect(screen.getByRole('button', { name: '第 1 个和弦 Em' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^第 2 个和弦/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    await user.click(within(drawer()).getByRole('button', { name: '载入 G 之后拐去 Am' }));
    expect(screen.getByRole('button', { name: '第 3 个和弦 Bm' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '加入 1 级 D' }));
    await user.click(screen.getByRole('button', { name: '保存这条' }));
    form = screen.getByRole('dialog', { name: '保存进行' });
    await user.clear(field());
    await user.type(field(), '经典走法');
    await user.click(within(form).getByRole('button', { name: '保存' }));
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    expect(within(drawer()).getByText('经典走法')).toBeTruthy();
    expect(within(drawer()).getByText('G 之后拐去 Am')).toBeTruthy();
    const [variant, , original] = readSavedProgressions();
    expect(original.steps.map((step) => step.degree)).toEqual([1, 5, 6, 4]);
    expect(variant.steps.map((step) => step.degree)).toEqual([1, 5, 6, 4, 1]);
    expect(variant.id).not.toBe(original.id);

    await user.click(within(drawer()).getByRole('button', { name: '删除 G 之后拐去 Am' }));
    await user.click(within(drawer()).getByRole('button', { name: '取消' }));
    expect(within(drawer()).getByText('G 之后拐去 Am')).toBeTruthy();
    await user.click(within(drawer()).getByRole('button', { name: '删除 G 之后拐去 Am' }));
    await user.click(within(drawer()).getByRole('button', { name: '确认删除 G 之后拐去 Am' }));
    reloaded.unmount();

    render(<ChordListening notify={notify} />);
    expect(screen.getByRole('button', { name: '第 5 个和弦 D' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    expect(within(drawer()).queryByText('G 之后拐去 Am')).toBeNull();
    expect(within(drawer()).getByText('经典走法')).toBeTruthy();
    expect(within(drawer()).getByText('ii')).toBeTruthy();
  });

  it('keeps the saved mode and explicit chord type when loading in an enharmonic key', async () => {
    addSavedProgression({
      name: '小调回归',
      mode: 'minor',
      steps: [
        { degree: 5, quality: '7' },
        { degree: 1, quality: 'triad' },
      ],
    });
    const user = userEvent.setup();
    render(<ChordListening notify={vi.fn()} />);
    await user.selectOptions(screen.getByLabelText('调性'), 'major:D♭');
    await user.click(screen.getByRole('button', { name: '我的进行' }));
    const drawer = screen.getByRole('dialog', { name: '我的进行' });
    expect(within(drawer).getByText('C♯ 小调')).toBeTruthy();
    await user.click(within(drawer).getByRole('button', { name: '载入 小调回归' }));
    expect(screen.getByLabelText('调性')).toHaveProperty('value', 'minor:C♯');
    expect(screen.getByRole('button', { name: '第 1 个和弦 G♯7' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '第 2 个和弦 C♯m' })).toBeTruthy();
  });
});
