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
  fireEvent.pointerDown(screen.getByRole('button', { name: /按住/ }), {
    button: 0,
    isPrimary: true,
  });
  expect(screen.getByText('识别中…').getAttribute('aria-busy')).toBe('true');
  await waitFor(() => expect(workers).toHaveLength(1));
  expect([...workers[0].postMessage.mock.calls[0][0]]).toEqual([0.5, 1]);
  await act(async () => workers[0].onmessage({ data: { failed: true } }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.pointerUp(screen.getByText('识别失败'));
  fireEvent.pointerDown(screen.getByRole('button', { name: /按住/ }), {
    button: 0,
    isPrimary: true,
  });
  fireEvent.pointerUp(screen.getByText('识别中…'));
  await waitFor(() => expect(workers).toHaveLength(2));
  await act(async () => workers[1].onmessage({ data: 'A 大调' }));
  expect(save).toHaveBeenCalledWith('A 大调');
  rerender(<KeyControl audio={audio} value="A 大调" onChange={save} />);
  expect(screen.queryByText('A 大调')).toBeNull();
  fireEvent.pointerDown(screen.getByRole('button', { name: /按住/ }), {
    button: 0,
    isPrimary: true,
  });
  fireEvent.pointerUp(screen.getByText('A 大调'));
  expect(screen.queryByText('A 大调')).toBeNull();
  expect(workers).toHaveLength(2);
  rerender(<KeyControl key="next" audio={audio} onChange={save} />);
  fireEvent.pointerDown(screen.getByRole('button', { name: /按住/ }), {
    button: 0,
    isPrimary: true,
  });
  await waitFor(() => expect(workers).toHaveLength(3));
  unmount();
  expect(workers[2].terminate).toHaveBeenCalled();
});

it('keeps cached answers hidden after interrupted holds and song changes', () => {
  const control = (id: string) => (
    <KeyControl key={id} audio={null} value="D 小调" onChange={vi.fn()} />
  );
  const { rerender } = render(control('first'));
  const button = screen.getByRole('button', { name: /按住/ });
  fireEvent.keyDown(button, { key: ' ' });
  expect(button.textContent).toBe('D 小调');
  fireEvent.keyUp(button, { key: ' ' });
  expect(button.getAttribute('aria-label')).toBe('按住看调性');
  fireEvent.pointerDown(button, { button: 0, isPrimary: true });
  fireEvent.pointerCancel(button);
  expect(button.getAttribute('aria-label')).toBe('按住看调性');
  fireEvent.pointerDown(button, { button: 0, isPrimary: true });
  fireEvent.blur(window);
  expect(button.getAttribute('aria-label')).toBe('按住看调性');
  fireEvent.keyDown(button, { key: 'Enter' });
  fireEvent(document, new Event('visibilitychange'));
  expect(button.getAttribute('aria-label')).toBe('按住看调性');
  fireEvent.pointerDown(button, { button: 0, isPrimary: true });
  expect(button.textContent).toBe('D 小调');
  rerender(control('second'));
  expect(screen.getByRole('button').getAttribute('aria-label')).toBe('按住看调性');
});
