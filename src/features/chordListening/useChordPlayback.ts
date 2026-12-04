import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioContext } from '../../hooks/useAudio';
import { createChordPiano, loadChordPiano } from './chordPiano';
import type { ListeningChord } from './harmony';

type Playback = { source: string; index: number };
type Run = { output?: GainNode; timer?: number; stopNotes?: (at: number) => void };
type PlaybackOptions = { loop?: boolean };
const LOOKAHEAD = 0.18;

export function useChordPlayback(notify: (message: string) => void) {
  const context = useRef<AudioContext | null>(null);
  const active = useRef<Run | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);

  const release = useCallback(() => {
    const run = active.current;
    active.current = null;
    window.clearInterval(run?.timer);
    if (run?.output) {
      const output = run.output;
      const time = output.context.currentTime;
      output.gain.setValueAtTime(1, time);
      output.gain.linearRampToValueAtTime(0, time + 0.025);
      run.stopNotes?.(time + 0.025);
      window.setTimeout(() => output.disconnect(), 40);
    }
  }, []);

  const stop = useCallback(() => {
    release();
    setPlayback(null);
  }, [release]);

  useEffect(
    () => () => {
      release();
      void context.current?.close().catch(() => {});
      context.current = null;
    },
    [release],
  );

  async function play(
    source: string,
    chords: readonly ListeningChord[],
    seconds: number,
    { loop = false }: PlaybackOptions = {},
  ) {
    if (!chords.length) return;
    release();
    const run: Run = {};
    active.current = run;
    setPlayback({ source, index: -1 });
    try {
      const audio = (context.current ??= createAudioContext());
      if (!audio) throw new Error('AudioContext unavailable');
      const [, buffer] = await Promise.all([audio.resume(), loadChordPiano(audio)]);
      if (active.current !== run) return;
      const output = (run.output = audio.createGain());
      output.connect(audio.destination);
      const start = audio.currentTime + 0.04;
      const finish = start + chords.length * seconds;
      const piano = createChordPiano(audio, output, buffer);
      run.stopNotes = piano.stop;
      let scheduled = 0;
      let lastIndex = -1;
      function tick() {
        if (active.current !== run) return;
        const now = audio!.currentTime;
        const elapsed = Math.floor((now - start) / seconds);
        if (!loop && now >= finish) {
          stop();
          return;
        }
        // Skip beats that elapsed while the browser suspended its timers.
        scheduled = Math.max(scheduled, elapsed);
        while (
          (loop || scheduled < chords.length) &&
          start + scheduled * seconds < now + LOOKAHEAD
        ) {
          const at = Math.max(now, start + scheduled * seconds);
          const remaining = start + (scheduled + 1) * seconds - at;
          piano.play(chords[scheduled % chords.length], at, remaining);
          scheduled++;
        }
        const index = elapsed < 0 ? -1 : elapsed % chords.length;
        if (index !== lastIndex) {
          lastIndex = index;
          setPlayback({ source, index });
        }
      }
      tick();
      run.timer = window.setInterval(tick, 30);
    } catch {
      if (active.current !== run) return;
      stop();
      notify('钢琴音色暂时无法播放，请重试。');
    }
  }

  return { playback, play, stop };
}
