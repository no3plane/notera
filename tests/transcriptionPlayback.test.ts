import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePlayback } from '../src/features/chordTranscription/usePlayback';

it('starts at zero, keeps seeks local and releases the audio URL', async () => {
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
    const { result, unmount } = renderHook(() => usePlayback(blob));
    act(() => {
      player.dispatchEvent(new Event('loadedmetadata'));
    });
    await waitFor(() => expect(result.current.decoded).toBeTruthy());
    expect(player.currentTime).toBe(0);
    expect(result.current.time).toBe(0);
    act(() => result.current.seek(72.5));
    expect(player.currentTime).toBe(72.5);
    expect(result.current.time).toBe(72.5);
    act(() => {
      player.dispatchEvent(new Event('pause'));
    });
    expect(result.current.time).toBe(72.5);
    act(() => {
      player.currentTime = 74;
      player.dispatchEvent(new Event('timeupdate'));
    });
    expect(player.currentTime).toBe(74);
    expect(player.playbackRate).toBe(1);
    unmount();
    const reopened = renderHook(() => usePlayback(blob));
    await waitFor(() => expect(reopened.result.current.decoded).toBeTruthy());
    expect(reopened.result.current.time).toBe(0);
    reopened.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:song');
  } finally {
    vi.unstubAllGlobals();
  }
});
