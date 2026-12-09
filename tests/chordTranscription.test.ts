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
  attachAudio,
  EMPTY_BEAT_GRID,
  newSong,
  packProject,
  unpackProject,
} from '../src/features/chordTranscription/projects';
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

describe('chord transcription project file', () => {
  it('round trips the audio bytes and score, assigning a separate library ID', async () => {
    const file = new File([new Uint8Array([23, 25, 227, 0])], '听写.mp3', { type: 'audio/mpeg' });
    const song = await newSong(file);
    song.project.duration = 2;
    const beats = detectedBeats([0.35, 0.99], 2);
    beats[1].chord = 'iiø7';
    song.project.analysis = {
      ...EMPTY_BEAT_GRID,
      mode: 'basic',
      beats,
      downbeatIds: [beats[1].id],
      fixedMeasureGrouping: true,
    };
    song.project.sections = [
      { time: 0, name: '主歌' },
      { time: beats[1].time, name: '副歌' },
    ];

    const restored = await unpackProject(packProject(song));
    expect(restored.project.id).not.toBe(song.project.id);
    expect(restored.project).toEqual({
      ...song.project,
      id: restored.project.id,
      updatedAt: restored.project.updatedAt,
    });
    expect(restored.audio?.type).toBe(file.type);
    expect(await restored.audio?.arrayBuffer()).toEqual(await file.arrayBuffer());
    await expect(unpackProject(packProject(song).slice(0, 15))).rejects.toThrow('无法读取此工程');
  });

  it('round trips the enhanced score using the same analysis field as the basic score', async () => {
    const song = await newSong(new File(['audio'], 'test.wav'));
    song.project.duration = 3;
    song.project.analysis = {
      mode: 'enhanced',
      meter: '3/4',
      downbeatIds: [1],
      beats: [{ id: 1, time: 0.5, chord: 'Am' }],
    };
    const { project } = await unpackProject(packProject(song));
    expect(project.analysis).toEqual(song.project.analysis);
    await expect(
      unpackProject(
        packProject({
          ...song,
          project: { ...project, analysis: { ...song.project.analysis, downbeatIds: [2] } },
        }),
      ),
    ).rejects.toThrow('无法读取此工程');
  });

  it('imports current-format scores with a legacy BPM field and omits it when exporting', async () => {
    const song = await newSong(new File(['audio'], 'test.wav'));
    const project = {
      ...song.project,
      duration: 3,
      analysis: { ...EMPTY_BEAT_GRID, mode: 'basic' as const, bpm: 120 },
    };
    const magic = new TextEncoder().encode('NOTERA4\n');
    const header = new TextEncoder().encode(JSON.stringify({ project, audioType: null }));
    const headerLength = new DataView(new ArrayBuffer(4));
    headerLength.setUint32(0, header.length);
    const file = new Blob([magic, headerLength.buffer, header]);

    const restored = await unpackProject(file);
    expect(restored.project.analysis).toEqual({ ...EMPTY_BEAT_GRID, mode: 'basic' });
    expect(await packProject({ audio: null, project }).text()).not.toContain('"bpm"');
  });

  it('relinks a score-only project to matching bytes without replacing the saved transcription', async () => {
    const file = new File([new Uint8Array([23, 25, 227, 0])], '原录音.mp3', { type: 'audio/mpeg' });
    const song = await newSong(file);
    song.project.duration = 2;
    song.project.analysis = {
      ...EMPTY_BEAT_GRID,
      mode: 'basic',
      beats: [{ id: 1, time: 0.25, chord: 'Cmaj7' }],
    };
    const score = await unpackProject(packProject({ ...song, audio: null }));
    expect(score.audio).toBeNull();
    expect(score.project.audioName).toBe(file.name);

    const wrongFile = new File([new Uint8Array([21, 25, 227, 0])], file.name);
    await expect(attachAudio(score, wrongFile)).rejects.toThrow('与工程记录的音频不符');
    const renamed = new File([file], '改过文件名.mp3');
    const relinked = await attachAudio(score, renamed);
    expect(relinked.project).toEqual(score.project);
    expect(relinked.audio).toBe(renamed);

    const bundle = new File([packProject(song)], '备份.notera');
    const fromBundle = await attachAudio(score, bundle);
    expect(fromBundle.project).toEqual(score.project);
    expect(await fromBundle.audio?.arrayBuffer()).toEqual(await file.arrayBuffer());
  });
});
