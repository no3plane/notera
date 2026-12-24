import { stems, type Stem } from './stemWave';

type Strip = { volume: number; solo: boolean; muted: boolean };
export type Mix = Record<Stem, Strip>;
const full = { volume: 100, solo: false, muted: false };
export const defaultMix: Mix = { bass: full, other: full, drums: full, vocals: full };
export type Listening = { mode: 'original' | 'mix'; mix: Mix };
export const initialListening: Listening = { mode: 'original', mix: defaultMix };

export function level(mix: Mix, id: Stem) {
  const strip = mix[id];
  if (strip.muted || (!strip.solo && stems.some((key) => mix[key].solo))) return 0;
  return strip.volume / 100;
}

export function createListening(media: HTMLMediaElement) {
  const ctx = new AudioContext();
  function channel() {
    const node = ctx.createGain();
    node.gain.value = 0;
    node.connect(ctx.destination);
    return node;
  }
  const dry = channel();
  dry.gain.value = 1;
  ctx.createMediaElementSource(media).connect(dry);
  const outputs = stems.map(() => channel());
  const track = new Audio();
  track.preload = 'auto';
  const split = ctx.createChannelSplitter(stems.length);
  ctx.createMediaElementSource(track).connect(split);
  outputs.forEach((output, index) => split.connect(output, index));
  let ready = false;
  let onFailure: () => void;
  function fallback() {
    if (events.signal.aborted || !ready) return;
    ready = false;
    track.pause();
    apply(settings);
    onFailure();
  }
  let settings = initialListening;
  const events = new AbortController();
  function apply(next: Listening) {
    settings = next;
    const mixing = ready && next.mode === 'mix';
    const audible = mixing && !track.paused && !track.seeking;
    dry.gain.setTargetAtTime(mixing ? 0 : 1, ctx.currentTime, 0.012);
    outputs.forEach((node, index) => {
      node.gain.setTargetAtTime(
        audible ? level(next.mix, stems[index]) : 0,
        ctx.currentTime,
        0.012,
      );
    });
  }
  function sync() {
    if (!ready) return;
    track.playbackRate = media.playbackRate;
    if (media.seeking || Math.abs(track.currentTime - media.currentTime) > 0.06)
      track.currentTime = Math.min(track.duration, media.currentTime);
    if (media.paused || media.ended) track.pause();
    else if (track.paused && !track.ended)
      void track.play().catch((error) => {
        if (error.name !== 'AbortError') fallback();
      });
  }
  for (const name of [
    'play',
    'playing',
    'pause',
    'seeking',
    'seeked',
    'ratechange',
    'timeupdate',
    'ended',
  ])
    media.addEventListener(name, sync, { signal: events.signal });
  for (const name of ['playing', 'pause', 'seeking', 'seeked'])
    track.addEventListener(name, () => apply(settings), { signal: events.signal });
  return {
    resume: () => ctx.resume(),
    close() {
      events.abort();
      track.pause();
      if (track.src) URL.revokeObjectURL(track.src);
      track.removeAttribute('src');
      track.load();
      return ctx.close();
    },
    apply,
    async attach(wav: Blob, fail: () => void) {
      await new Promise<void>((resolve, reject) => {
        track.oncanplay = () => resolve();
        track.onerror = () => reject(new Error('Invalid stems'));
        if (track.src) URL.revokeObjectURL(track.src);
        track.src = URL.createObjectURL(wav);
      });
      if (events.signal.aborted) return;
      onFailure = fail;
      track.onerror = fallback;
      track.oncanplay = null;
      ready = true;
      sync();
      apply(settings);
    },
  };
}
