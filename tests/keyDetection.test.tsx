import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { expect, it, vi, afterEach } from 'vitest';
import { normalizePeak, readKey } from '../src/features/chordTranscription/keyDetection';
import { KeyControl } from '../src/features/chordTranscription/KeyControl';

afterEach(() => vi.unstubAllGlobals());

it('uses absolute peak and rejects silence', () => {
  const pcm = new Float32Array([0.25, -0.5]);
  normalizePeak(pcm);
  expect([...pcm]).toEqual([0.5, -1]);
  expect(() => normalizePeak(new Float32Array(3))).toThrow();
});

it('uses the supplied label ordering, rejecting invalid predictions', () => {
  const scores = new Float32Array(24);
  expect(() => readKey(scores, [])).toThrow();
  scores[2] = 0.09;
  expect(readKey(scores, ['A Major', 'B minor', 'Bb minor'])).toBe('Bb 小调');
  scores[0] = 0.1;
  expect(readKey(scores, ['A Major'])).toBe('A 大调');
  scores[1] = NaN;
  expect(() => readKey(scores, [])).toThrow();
});

it('runs on demand, allows retry, and terminates on song removal', async () => {
  const workers: MockWorker[] = [];
  class MockWorker {
    constructor() {
      workers.push(this);
    }
    postMessage = vi.fn();
    terminate = vi.fn();
    onmessage!: (event: { data: unknown }) => void;
  }
  vi.stubGlobal('Worker', MockWorker);
  const audio = {
    sampleRate: 22050,
    length: 2,
    numberOfChannels: 2,
    getChannelData: (i: number) => new Float32Array([i, 1]),
  } as AudioBuffer;
  const save = vi.fn();
  const { rerender, unmount } = render(<KeyControl audio={audio} onChange={save} />);
  expect(workers).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '显示调性' }));
  expect(screen.getByText('识别中…').getAttribute('aria-busy')).toBe('true');
  await waitFor(() => expect(workers).toHaveLength(1));
  expect([...workers[0].postMessage.mock.calls[0][0]]).toEqual([0.5, 1]);
  await act(async () => workers[0].onmessage({ data: { failed: true } }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '隐藏调性' }));
  fireEvent.click(screen.getByRole('button', { name: '显示调性' }));
  fireEvent.click(screen.getByRole('button', { name: '隐藏调性' }));
  await waitFor(() => expect(workers).toHaveLength(2));
  await act(async () => workers[1].onmessage({ data: 'A 大调' }));
  expect(save).toHaveBeenCalledWith('A 大调');
  rerender(<KeyControl audio={audio} value="A 大调" onChange={save} />);
  expect(screen.queryByText('A 大调')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '显示调性' }));
  fireEvent.click(screen.getByRole('button', { name: '隐藏调性' }));
  expect(screen.queryByText('A 大调')).toBeNull();
  expect(workers).toHaveLength(2);
  rerender(<KeyControl key="next" audio={audio} onChange={save} />);
  fireEvent.click(screen.getByRole('button', { name: '显示调性' }));
  await waitFor(() => expect(workers).toHaveLength(3));
  unmount();
  expect(workers[2].terminate).toHaveBeenCalled();
});

it('toggles the key and editor together and resets on song changes', () => {
  const control = (id: string) => (
    <KeyControl key={id} audio={null} value="D 小调" onChange={vi.fn()} />
  );
  const { rerender } = render(control('first'));
  const button = screen.getByRole('button', { name: '显示调性' });
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.click(button);
  fireEvent.blur(button);
  expect(screen.getByRole('status').textContent).toBe('D 小调');
  expect(button.getAttribute('aria-label')).toBe('隐藏调性');
  expect(screen.getByRole('combobox')).toBeTruthy();
  fireEvent.click(button);
  expect(button.textContent).toBe('调性');
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.click(button);
  rerender(control('second'));
  expect(screen.getByRole('button').textContent).toBe('调性');
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('allows a manual correction, keeps the correction visible and supports fresh detection', async () => {
  const save = vi.fn();
  const audio = {
    sampleRate: 22050,
    length: 1,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array([1]),
  } as unknown as AudioBuffer;
  const terminate = vi.fn();
  const post = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      postMessage = post;
      terminate = terminate;
    },
  );
  const { rerender } = render(<KeyControl audio={audio} value="Bb 大调" onChange={save} />);
  fireEvent.click(screen.getByRole('button'));
  const select = screen.getByRole('combobox', { name: '手动修改调性' }) as HTMLSelectElement;
  expect(select.value).toBe('B♭ 大调');
  fireEvent.change(select, { target: { value: 'detect' } });
  await waitFor(() => expect(screen.getByText('识别中…')).toBeTruthy());
  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  fireEvent.change(select, { target: { value: 'F♯ 小调' } });
  expect(terminate).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledExactlyOnceWith('F♯ 小调');
  rerender(<KeyControl audio={audio} value="F♯ 小调" onChange={save} />);
  expect(screen.getByRole('status').textContent).toBe('F♯ 小调');
  expect(select.closest('label')?.textContent).toContain('F♯ 小调');
});
