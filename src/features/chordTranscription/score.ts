export const METERS = { '2/4': 2, '3/4': 3, '4/4': 4, '5/4': 5, '6/8': 2 } as const;
export type Meter = keyof typeof METERS;

export interface Beat {
  id: number;
  time: number;
  chord: string;
}

export interface Score {
  meter: Meter;
  firstBeat: number | null;
  beats: Beat[];
  downbeatIds?: number[];
  fixedMeasureGrouping?: boolean;
}

export interface Measure {
  number: number;
  start: number;
  end: number;
  beats: Beat[];
}

export interface TimeRange {
  start: number;
  end: number;
}

export const MIN_BEAT_GAP = 0.03;

export function measuresFor(score: Score, duration: number): Measure[] {
  const { beats, meter, firstBeat } = score;
  if (!beats.length) return [];
  if (!score.fixedMeasureGrouping && score.downbeatIds !== undefined) {
    const boundaries = new Set(score.downbeatIds);
    const starts = beats.flatMap((beat, index) => (boundaries.has(beat.id) ? [index] : []));
    if (!starts.length) return [{ number: 0, start: beats[0].time, end: duration, beats }];
    const firstFullMeasure = starts[0];
    const anchor = Math.max(
      0,
      starts.findIndex((index) => beats[index].id === firstBeat),
    );
    if (firstFullMeasure > 0) starts.unshift(0);
    const hasPickup = firstFullMeasure > 0;
    return starts.map((start, index) => {
      const end = starts[index + 1] ?? beats.length;
      const relative = index - Number(hasPickup) - anchor;
      return {
        number: hasPickup && index === 0 ? 0 : relative + Number(relative >= 0),
        start: beats[start].time,
        end: beats[end]?.time ?? duration,
        beats: beats.slice(start, end),
      };
    });
  }
  const size = METERS[meter];
  const anchor = Math.max(
    0,
    beats.findIndex((beat) => beat.id === firstBeat),
  );
  const pickup = anchor % size;
  const measures: Measure[] = [];
  for (let i = 0; i < beats.length;) {
    const next = i + (i === 0 && pickup ? pickup : size);
    const number =
      i === 0 && pickup ? 0 : i < anchor ? (i - anchor) / size : (i - anchor) / size + 1;
    measures.push({
      number,
      start: beats[i].time,
      end: beats[next]?.time ?? duration,
      beats: beats.slice(i, next),
    });
    i = next;
  }
  return measures;
}

export function beatIndexAt(beats: Beat[], time: number): number {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (beats[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function snapDownbeats(beats: Beat[], times: number[]): number[] {
  if (!beats.length) return [];
  const ids = new Set<number>();
  for (const time of times) {
    if (!Number.isFinite(time)) continue;
    const index = beatIndexAt(beats, time);
    const before = beats[index];
    const after = beats[index + 1];
    const closest = after && (!before || after.time - time < time - before.time) ? after : before;
    if (closest) ids.add(closest.id);
  }
  return beats.filter((beat) => ids.has(beat.id)).map((beat) => beat.id);
}

export function measureIndexAt(measures: Measure[], time: number): number {
  const index = measures.findIndex((measure) => time < measure.end);
  return index < 0 ? measures.length - 1 : index;
}

export function detectedBeats(times: number[], duration: number): Beat[] {
  const beats: Beat[] = [];
  for (const time of times) {
    const previous = beats.at(-1);
    if (
      Number.isFinite(time) &&
      time >= 0 &&
      time < duration &&
      (!previous || time - previous.time >= MIN_BEAT_GAP)
    ) {
      beats.push({ id: beats.length + 1, time, chord: '' });
    }
  }
  return beats;
}

export function formatTime(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function measureName(number: number): string {
  return number === 0 ? '弱起' : number < 0 ? `前置小节 ${-number}` : `第 ${number} 小节`;
}
