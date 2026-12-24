import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePlayback } from '../src/features/chordTranscription/usePlayback';

it('restores position, commits seeks and releases the audio URL', async () => {
  const player = document.createElement('audio');
  Object.defineProperty(player, 'duration', { value: 120 });
  player.pause = vi.fn();
  player.load = vi.fn();
  const revoke = vi.fn();
  vi.stubGlobal(
    'Audio',
    vi.fn(function () {
      return player;
    }),
  );
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:song', revokeObjectURL: revoke });
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      async decodeAudioData() {
        return {};
      }
    },
  );
  const blob = new Blob();
  blob.arrayBuffer = async () => new ArrayBuffer(0);
  try {
    const { result, unmount } = renderHook(() => usePlayback(blob, 54));
    act(() => {
      player.dispatchEvent(new Event('loadedmetadata'));
    });
    await waitFor(() => expect(result.current.decoded).toBeTruthy());
    expect(player.currentTime).toBe(54);
    expect(result.current.time).toBe(54);
    act(() => result.current.seek(72.5));
    expect(player.currentTime).toBe(72.5);
    expect(result.current.commitPosition).toBe(72.5);
    act(() => {
      player.dispatchEvent(new Event('ended'));
    });
    expect(result.current.commitPosition).toBe(0);
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:song');
  } finally {
    vi.unstubAllGlobals();
  }
});
