// @vitest-environment node
import { beatPeakTimes } from '../src/features/chordTranscription/beatAnalysis';
import { beatThisWindows } from '../src/features/chordTranscription/beatThisWindows';
import { describe, expect, it } from 'vitest';
import {
  beatIndexAt,
  detectedBeats,
  measuresFor,
  snapDownbeats,
} from '../src/features/chordTranscription/score';

import {
  previewHalfTempo,
  restoreHalfTempoBeats,
} from '../src/features/chordTranscription/halfTempo';
import type { ChordDecision } from '../src/features/chordTranscription/halfTempo';

it('reuses model scores to include weaker peaks or apply a stricter beat threshold', () => {
  const scores = new Float32Array(24).fill(-5);
  scores[2] = -1;
  scores[10] = 0.4;
  scores[11] = 0.3;
  scores[19] = 2;

  expect(beatPeakTimes(scores, 20)).toEqual([0.04, 0.2, 0.38]);
  expect(beatPeakTimes(scores)).toEqual([0.2, 0.38]);
  expect(beatPeakTimes(scores, 75)).toEqual([0.38]);
  expect(beatPeakTimes(scores, 90)).toEqual([]);
});

it('matches the reference for tied adjacent peaks and keeps distinct peaks two frames apart', () => {
  const scores = new Float32Array(16).fill(-5);
  for (const frame of [2, 3, 8, 10]) scores[frame] = 2;
  expect(beatPeakTimes(scores)).toEqual([0.05, 0.16, 0.2]);
});

it('pads short tracks, trims ordinary seams and keeps earlier predictions at the shifted tail', () => {
  expect([...beatThisWindows(1000)]).toEqual([{ inputStart: -6, outputStart: 0, outputEnd: 1000 }]);
  expect([...beatThisWindows(2976)]).toEqual([
    { inputStart: -6, outputStart: 0, outputEnd: 1488 },
    { inputStart: 1482, outputStart: 1488, outputEnd: 2976 },
  ]);
  expect([...beatThisWindows(3000)]).toEqual([
    { inputStart: -6, outputStart: 0, outputEnd: 1488 },
    { inputStart: 1482, outputStart: 1488, outputEnd: 2976 },
    { inputStart: 1506, outputStart: 2976, outputEnd: 3000 },
  ]);
});

describe('chord transcription score', () => {
  it('uses every detected boundary for mixed-length measures and retains the fixed option', () => {
    const beats = detectedBeats([0.1, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5], 5);
    beats[4].chord = 'G/B';
    const downbeatIds = snapDownbeats(beats, [0.52, 1.98, 2.02, 4.02]);
    expect(downbeatIds).toEqual([beats[1].id, beats[4].id, beats[8].id]);
    const score = { beats, downbeatIds, meter: '4/4' } as const;
    const detected = measuresFor(score);
    expect(detected.map(({ number, start, beats }) => [number, start, beats.length])).toEqual([
      [1, 0.1, 1],
      [2, 0.5, 3],
      [3, 2, 4],
      [4, 4, 2],
    ]);
    expect(detected[2].beats[0].chord).toBe('G/B');
    expect(measuresFor({ ...score, fixedMeasureGrouping: true }).map(({ start }) => start)).toEqual(
      [0.1, 2, 4],
    );
  });

  it('keeps every chord when removing all explicit downbeats', () => {
    const beats = detectedBeats([0.2, 0.7, 1.2], 2);
    beats[1].chord = 'Am';
    const score = { beats, meter: '4/4' } as const;
    const unmarked = measuresFor({ ...score, downbeatIds: [] });
    expect(unmarked).toEqual([{ number: 1, start: 0.2, beats }]);
    const marked = measuresFor({ ...score, downbeatIds: [beats[1].id] });
    expect(marked.map(({ number, start }) => [number, start])).toEqual([
      [1, 0.2],
      [2, 0.7],
    ]);
    expect(marked[1].beats[0].chord).toBe('Am');
  });

  it('preserves non-uniform timestamps and written chords when regrouping measures', () => {
    const beats = detectedBeats([0.1, 0.7, 1.32, 1.82, 2.39, 2.9, 3.45], 4);
    beats[3].chord = 'G/B';
    const regrouped = measuresFor({ beats, meter: '3/4' });
    expect(
      regrouped.map((measure) => [measure.number, measure.start, measure.beats.length]),
    ).toEqual([
      [1, 0.1, 3],
      [2, 1.82, 3],
      [3, 3.45, 1],
    ]);
    expect(regrouped[1].beats[0]).toEqual(beats[3]);
    expect(beatIndexAt(beats, 0.09)).toBe(-1);
    expect(beats[beatIndexAt(beats, 1.84)]).toEqual(beats[3]);
  });
});

describe('half-tempo calibration', () => {
  it('previews both phases using the existing uneven timestamps', () => {
    const beats = detectedBeats([0.12, 0.4, 0.71, 0.98, 1.32, 1.62, 1.94], 3);
    const odd = previewHalfTempo(beats, 1, new Map());
    const even = previewHalfTempo(beats, 0, new Map());
    expect(odd.beats).toEqual([beats[1], beats[3], beats[5]]);
    expect(even.beats).toEqual([beats[0], beats[2], beats[4], beats[6]]);
  });

  it('requires individual decisions, reserves blank destinations, and restores moved notes on undo', () => {
    const beats = detectedBeats([0.12, 0.4, 0.71, 0.98, 1.32, 1.62, 1.94], 3);
    beats[1].chord = 'Cmaj7';
    beats[3].chord = 'iiø7';
    beats[4].chord = 'G/B';
    beats[5].chord = 'Dm';
    const [early, cm, shared, ii, occupied, dm, late] = beats.map((beat) => beat.id);
    const choices = new Map<number, ChordDecision>([
      [cm, shared],
      [ii, shared],
      [dm, 'remove'],
    ]);
    const conflict = previewHalfTempo(beats, 0, choices);
    expect(conflict.conflicts.map(({ decision }) => decision)).toEqual([
      shared,
      undefined,
      'remove',
    ]);
    expect(conflict.conflicts[1].destinations).toEqual([]);

    choices.set(cm, early);
    const resolved = previewHalfTempo(beats, 0, choices);
    expect(resolved.conflicts.map(({ decision }) => decision)).toEqual([early, shared, 'remove']);
    expect(resolved.beats.map(({ id, chord }) => [id, chord])).toEqual([
      [early, 'Cmaj7'],
      [shared, 'iiø7'],
      [occupied, 'G/B'],
      [late, ''],
    ]);
    const editedAfterApplying = resolved.beats.map((beat) =>
      beat.id === late || beat.id === early ? { ...beat, chord: 'Am' } : beat,
    );
    expect(restoreHalfTempoBeats(beats, editedAfterApplying, resolved.movedChords)).toEqual([
      { ...beats[0], chord: 'Am' },
      ...beats.slice(1, -1),
      { ...beats[6], chord: 'Am' },
    ]);
  });
});
