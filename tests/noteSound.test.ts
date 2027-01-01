import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { midi } from '../src/lib/theory';
import { degreeNote, useNoteSound } from '../src/features/chordTranscription/useNoteSound';
import * as piano from '../src/features/chordListening/chordPiano';
import * as audio from '../src/hooks/useAudio';

it('maps movable do and la-based minor including accidentals and octaves', () => {
  expect([1, 2, 3, 4, 5, 6, 7].map((d) => midi(degreeNote('G 大调', d, 0)))).toEqual([
    55, 57, 59, 60, 62, 64, 66,
  ]);
  expect(midi(degreeNote('A 小调', 6, 0))).toBe(69);
  expect(midi(degreeNote('B♭ 大调', 1, 1))).toBe(70);
  expect(midi(degreeNote('F# 小调', 6, -1))).toBe(54);
  expect(midi(degreeNote(undefined, 1, 0))).toBe(60);
});
it('plays one note, remembers mute and releases the audio context', async () => {
  const play = vi.fn(),
    stop = vi.fn(),
    close = vi.fn();
  vi.spyOn(audio, 'createAudioContext').mockReturnValue({
    resume: async () => {},
    currentTime: 1,
    close,
  } as unknown as AudioContext);
  vi.spyOn(piano, 'loadChordPiano').mockResolvedValue({} as AudioBuffer);
  vi.spyOn(piano, 'createChordPiano').mockReturnValue({ play, stop });
  const hook = renderHook(() => useNoteSound('G 大调'));
  await act(() => hook.result.current.playNote(7));
  expect(midi(play.mock.calls[0][0].tones[0])).toBe(66);
  act(() => hook.result.current.toggleSound());
  await act(() => hook.result.current.playNote(3));
  expect(play).toHaveBeenCalledTimes(1);
  hook.unmount();
  expect(close).toHaveBeenCalledOnce();
  const again = renderHook(() => useNoteSound());
  expect(again.result.current.enabled).toBe(false);
  act(() => again.result.current.toggleSound());
  again.unmount();
  localStorage.removeItem('notera-note-sound');
});

it('previews each tone of a cell in order and cancels the sequence on a blank or mute', async () => {
  const play = vi.fn(),
    stop = vi.fn();
  vi.spyOn(audio, 'createAudioContext').mockReturnValue({
    resume: async () => {},
    currentTime: 2,
    close: vi.fn(),
  } as unknown as AudioContext);
  vi.spyOn(piano, 'loadChordPiano').mockResolvedValue({} as AudioBuffer);
  vi.spyOn(piano, 'createChordPiano').mockReturnValue({ play, stop });
  const hook = renderHook(() => useNoteSound('C 大调'));
  await act(() => hook.result.current.previewCell("1,35'"));
  expect(play.mock.calls.map(([chord]) => midi(chord.tones[0]))).toEqual([48, 64, 79]);
  expect(play.mock.calls.map(([, at]) => at)).toEqual([2, 2.26, 2.52]);
  await act(() => hook.result.current.previewCell(''));
  expect(stop).toHaveBeenCalledWith(2);
  act(() => hook.result.current.toggleSound());
  await act(() => hook.result.current.previewCell('2'));
  expect(play).toHaveBeenCalledTimes(3);
  hook.unmount();
  localStorage.removeItem('notera-note-sound');
});
