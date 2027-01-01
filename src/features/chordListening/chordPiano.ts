import { midi } from '../../lib/theory';
import type { ListeningChord } from './harmony';
import pianoUrl from './upright-piano.mp3';

// The samples are packed into the MP3 in this order, at fixed 2.2-second offsets.
const SAMPLE_PITCHES = [49, 53, 57, 61, 65, 69, 73];
const SAMPLE_SPACING = 2.2;
const pianoBuffers = new WeakMap<AudioContext, Promise<AudioBuffer>>();

export function loadChordPiano(audio: AudioContext) {
  const cached = pianoBuffers.get(audio);
  if (cached) return cached;
  const load = fetch(pianoUrl)
    .then((response) => {
      if (!response.ok) throw new Error('Piano samples unavailable');
      return response.arrayBuffer();
    })
    .then((samples) => audio.decodeAudioData(samples))
    .catch((error: unknown) => {
      pianoBuffers.delete(audio);
      throw error;
    });
  pianoBuffers.set(audio, load);
  return load;
}

export function createChordPiano(audio: AudioContext, output: AudioNode, buffer: AudioBuffer) {
  const active = new Map<AudioBufferSourceNode, number>();

  function play(chord: Pick<ListeningChord, 'tones'>, at: number, seconds: number) {
    // Leave time between strikes, even when a chord is repeated or the sequence loops.
    const end = at + Math.min(seconds * 0.88, 1.65);
    const level = 0.8 / Math.sqrt(chord.tones.length);
    chord.tones.forEach((tone, index) => {
      const time = at + index * 0.011;
      if (end - time < 0.045) return;

      const pitch = midi(tone);
      const sample = SAMPLE_PITCHES.reduce(
        (nearest, base, position) =>
          Math.abs(pitch - base) < Math.abs(pitch - SAMPLE_PITCHES[nearest]) ? position : nearest,
        0,
      );
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 2 ** ((pitch - SAMPLE_PITCHES[sample]) / 12);

      const gain = audio.createGain();
      gain.gain.value = level;
      gain.gain.setValueAtTime(level, end - 0.04);
      gain.gain.linearRampToValueAtTime(0, end);
      source.connect(gain).connect(output);
      active.set(source, end);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        active.delete(source);
      };
      source.start(time, sample * SAMPLE_SPACING);
      source.stop(end);
    });
  }

  function stop(at: number) {
    for (const [source, end] of active) {
      if (end > at) source.stop(at);
    }
    active.clear();
  }

  return { play, stop };
}
