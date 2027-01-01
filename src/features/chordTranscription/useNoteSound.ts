import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioContext } from '../../hooks/useAudio';
import { midi, NATURAL, transpose } from '../../lib/theory';
import type { Letter, Note } from '../../lib/types';
import { createChordPiano, loadChordPiano } from '../chordListening/chordPiano';

const preference = 'notera-note-sound';
export function degreeNote(key: string | undefined, digit: number, octave: number) {
  const [, letter, accidental, mode] = /^([A-G])([#b♯♭]?) (大调|小调)$/.exec(key ?? '') ?? [];
  const tonic: Note = {
    letter: (letter || 'C') as Letter,
    acc: !accidental ? 0 : /[#♯]/.test(accidental) ? 1 : -1,
    octave: 4,
  };
  // In minor, la is the tonic. Keep middle do near middle C.
  const doNote = mode === '小调' ? transpose(tonic, 3, 3, 1) : tonic;
  doNote.octave += octave - Math.floor((midi(doNote) - 55) / 12);
  return transpose(doNote, digit, NATURAL[digit - 1], 1);
}

export function useNoteSound(key?: string) {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(preference) !== 'off';
    } catch {
      return true;
    }
  });
  const [failed, setFailed] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const piano = useRef<ReturnType<typeof createChordPiano> | null>(null);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
      void context.current?.close();
      context.current = null;
      piano.current = null;
    },
    [],
  );

  const stop = useCallback(() => {
    sequence.current++;
    if (context.current) piano.current?.stop(context.current.currentTime);
  }, []);

  function toggleSound() {
    stop();
    setEnabled(!enabled);
    setFailed(false);
    try {
      localStorage.setItem(preference, enabled ? 'off' : 'on');
    } catch {
      /* Session only. */
    }
  }

  function playNote(digit: number, octave = 0) {
    return playNotes([degreeNote(key, digit, octave)]);
  }

  function previewCell(value = '') {
    const notes = Array.from(value.matchAll(/([1-7])([',]?)/g), ([, digit, mark]) =>
      degreeNote(key, Number(digit), mark === "'" ? 1 : mark === ',' ? -1 : 0),
    );
    return playNotes(notes);
  }

  async function playNotes(notes: Note[]) {
    if (!enabled) return;
    stop();
    if (!notes.length) return;
    const id = sequence.current;
    try {
      const audio = (context.current ??= createAudioContext());
      if (!audio) throw Error();
      const [, buffer] = await Promise.all([audio.resume(), loadChordPiano(audio)]);
      if (id !== sequence.current) return;
      const instrument = (piano.current ??= createChordPiano(audio, audio.destination, buffer));
      const start = audio.currentTime;
      const spacing = 0.26;
      notes.forEach((tone, index) => {
        instrument.play(
          { tones: [tone] },
          start + index * spacing,
          index === notes.length - 1 ? 0.48 : spacing,
        );
      });
      setFailed(false);
    } catch {
      if (id === sequence.current) setFailed(true);
    }
  }
  return { enabled, toggleSound, playNote, previewCell, stop, failed };
}
