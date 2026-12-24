import { act, renderHook, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { useStemMixer } from '../src/features/chordTranscription/useStemMixer';
import { defaultMix } from '../src/features/chordTranscription/listening';
import * as listening from '../src/features/chordTranscription/listening';
import * as storage from '../src/features/chordTranscription/stemStorage';

it('restores local tracks and mix without starting a separation worker', async () => {
  const wav = new Blob(['four channels']);
  const audio = new Blob(['original']);
  const directory = {
    getDirectoryHandle: async () => ({ getFileHandle: async () => ({}) }),
  } as unknown as FileSystemDirectoryHandle;
  const mix = { ...defaultMix, bass: { ...defaultMix.bass, volume: 40 } };
  const attach = vi.fn().mockResolvedValue(undefined);
  const apply = vi.fn();
  vi.spyOn(listening, 'createListening').mockReturnValue({
    attach,
    apply,
    close: async () => {},
    resume: async () => {},
  });
  const load = vi.spyOn(storage, 'loadStems').mockResolvedValue(wav);
  const worker = vi.fn();
  vi.stubGlobal('Worker', worker);
  try {
    const { result, unmount } = renderHook(() =>
      useStemMixer(audio, { current: document.createElement('audio') }, vi.fn(), {
        directory,
        mix,
        onMix: vi.fn(),
      }),
    );
    await waitFor(() => expect(result.current.controls.separation.phase).toBe('stored'));
    expect(load).not.toHaveBeenCalled();
    await act(() => result.current.controls.separate());
    expect(attach).toHaveBeenCalledWith(wav, expect.any(Function));
    expect(result.current.controls.listening).toEqual({ mode: 'mix', mix });
    expect(worker).not.toHaveBeenCalled();
    unmount();
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
