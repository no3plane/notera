import { MAJOR_KEYS, majorKeyChords } from '../../lib/chordHarmony';
import { name, transpose } from '../../lib/theory';
import type { Note } from '../../lib/types';

export type KeyMode = 'major' | 'minor';
const MINOR_KEYS = [
  ['C', 'C', 0],
  ['C♯', 'C', 1], // taste-skill-ignore: musical accidental
  ['D', 'D', 0],
  ['E♭', 'E', -1], // taste-skill-ignore: musical accidental
  ['E', 'E', 0],
  ['F', 'F', 0],
  ['F♯', 'F', 1], // taste-skill-ignore: musical accidental
  ['G', 'G', 0],
  ['G♯', 'G', 1], // taste-skill-ignore: musical accidental
  ['A', 'A', 0],
  ['B♭', 'B', -1], // taste-skill-ignore: musical accidental
  ['B', 'B', 0],
] as const;

export const LISTENING_KEYS = { major: MAJOR_KEYS, minor: MINOR_KEYS };
export type ListeningKey = (typeof LISTENING_KEYS)[KeyMode][number][0];
export const KEY_MODE_LABELS: Record<KeyMode, string> = { major: '大调', minor: '小调' };

export function listeningKeyInMode(key: ListeningKey, from: KeyMode, to: KeyMode): ListeningKey {
  const position = LISTENING_KEYS[from].findIndex(([label]) => label === key);
  return LISTENING_KEYS[to][Math.max(0, position)][0];
}

export const DEGREES = [1, 2, 3, 4, 5, 6, 7] as const;
type Degree = (typeof DEGREES)[number];
const ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

type Interval = readonly [degree: number, semitones: number];
const MAJOR: readonly Interval[] = [
  [3, 4],
  [5, 7],
];
const MINOR: readonly Interval[] = [
  [3, 3],
  [5, 7],
];
const DIM: readonly Interval[] = [
  [3, 3],
  [5, 6],
];
// The root is shared by all qualities. Each pair preserves the written interval.
const QUALITIES = {
  major: ['大三和弦', '', '', MAJOR],
  minor: ['小三和弦', 'm', '', MINOR],
  dim: ['减三和弦', 'dim', '°', DIM],
  aug: [
    '增三和弦',
    'aug',
    '+',
    [
      [3, 4],
      [5, 8],
    ],
  ],
  maj7: ['大七和弦', 'maj7', 'maj7', [...MAJOR, [7, 11]]],
  m7: ['小七和弦', 'm7', '7', [...MINOR, [7, 10]]],
  '7': ['属七和弦', '7', '7', [...MAJOR, [7, 10]]],
  m7b5: ['半减七和弦', 'm7♭5', 'ø7', [...DIM, [7, 10]]], // taste-skill-ignore: musical accidental
  dim7: ['减七和弦', 'dim7', '°7', [...DIM, [7, 9]]],
  mMaj7: ['小大七和弦', 'm(maj7)', 'maj7', [...MINOR, [7, 11]]],
  sus2: [
    '挂二和弦',
    'sus2',
    'sus2',
    [
      [2, 2],
      [5, 7],
    ],
  ],
  sus4: [
    '挂四和弦',
    'sus4',
    'sus4',
    [
      [4, 5],
      [5, 7],
    ],
  ],
  '7sus4': [
    '属七挂四和弦',
    '7sus4',
    '7sus4',
    [
      [4, 5],
      [5, 7],
      [7, 10],
    ],
  ],
  add9: ['大三加九和弦', 'add9', 'add9', [...MAJOR, [9, 14]]],
  mAdd9: ['小三加九和弦', 'm(add9)', 'add9', [...MINOR, [9, 14]]],
  '6': ['大六和弦', '6', '6', [...MAJOR, [6, 9]]],
  m6: ['小六和弦', 'm6', '6', [...MINOR, [6, 9]]],
  maj9: ['大九和弦', 'maj9', 'maj9', [...MAJOR, [7, 11], [9, 14]]],
  m9: ['小九和弦', 'm9', '9', [...MINOR, [7, 10], [9, 14]]],
  '9': ['属九和弦', '9', '9', [...MAJOR, [7, 10], [9, 14]]],
} satisfies Record<
  string,
  readonly [label: string, symbol: string, roman: string, intervals: readonly Interval[]]
>;

type ExplicitQuality = keyof typeof QUALITIES;
type DiatonicQuality = 'triad' | 'seventh';
export type ListeningQuality = DiatonicQuality | ExplicitQuality;
export interface ChordStep {
  degree: Degree;
  quality: ListeningQuality;
}
export interface ListeningChord extends ChordStep {
  symbol: string;
  roman: string;
  tones: Note[];
}

export const toneNames = (chord: ListeningChord) =>
  chord.tones.map((tone) => name(tone, false)).join(' · ');

export const QUALITY_OPTIONS = Object.entries(QUALITIES).map(([quality, [label, suffix]]) => ({
  quality: quality as ExplicitQuality,
  label: suffix ? `${suffix} · ${label}` : label,
}));

const MINOR_QUALITIES = {
  triad: ['minor', 'dim', 'major', 'minor', 'minor', 'major', 'major'],
  seventh: ['m7', 'm7b5', 'maj7', 'm7', 'm7', 'maj7', '7'],
} satisfies Record<DiatonicQuality, readonly ExplicitQuality[]>;

export function resolveChords(key: ListeningKey, mode: KeyMode, steps: readonly ChordStep[]) {
  const [, letter, acc] =
    LISTENING_KEYS[mode].find(([label]) => label === key) ?? LISTENING_KEYS[mode][0];
  const tonic = { letter, acc, octave: 3 };
  const majorTriads = mode === 'major' ? majorKeyChords(tonic, 'triad') : null;
  const majorSevenths = mode === 'major' ? majorKeyChords(tonic, 'seventh') : null;
  return steps.map((step): ListeningChord => {
    const index = step.degree - 1;
    const root = majorTriads?.[index].root ?? transpose(tonic, step.degree, MINOR_SCALE[index], 1);
    const kind = step.quality;
    const quality =
      kind === 'triad'
        ? (majorTriads?.[index].quality ?? MINOR_QUALITIES.triad[index])
        : kind === 'seventh'
          ? (majorSevenths?.[index].quality ?? MINOR_QUALITIES.seventh[index])
          : kind;
    const [, suffix, romanSuffix, intervals] = QUALITIES[quality];
    const romanBase =
      intervals[0][0] === 3 && intervals[0][1] === 3 ? ROMANS[index].toLowerCase() : ROMANS[index];
    // Keep root-position chords in a comfortable register in every key.
    const voicedRoot = root.octave > 3 ? { ...root, octave: root.octave - 1 } : root;
    return {
      ...step,
      symbol: name(root, false) + suffix,
      roman: romanBase + romanSuffix,
      tones: [
        voicedRoot,
        ...intervals.map(([degree, distance]) => transpose(voicedRoot, degree, distance, 1)),
      ],
    };
  });
}

export const COMPOSER_LIMIT = 32;

export function readChordSteps(value: unknown): ChordStep[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (step): step is ChordStep =>
        step &&
        DEGREES.includes(step.degree) &&
        typeof step.quality === 'string' &&
        (step.quality === 'triad' ||
          step.quality === 'seventh' ||
          Object.hasOwn(QUALITIES, step.quality)),
    )
    .slice(0, COMPOSER_LIMIT);
}

const STORAGE_KEY = 'notera.chord-listening.v1';
export interface ListeningSettings {
  key: ListeningKey;
  mode: KeyMode;
  tempo: number;
  loop: boolean;
  steps: ChordStep[];
}
export function readListeningSettings(): ListeningSettings {
  const fallback: ListeningSettings = {
    key: 'C',
    mode: 'major',
    tempo: 90,
    loop: false,
    steps: [],
  };
  try {
    const data: Partial<ListeningSettings> | null = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    );
    if (!data) return fallback;
    const mode = data.mode === 'minor' ? 'minor' : 'major';
    return {
      mode,
      key: LISTENING_KEYS[mode].find(([label]) => label === data.key)?.[0] ?? fallback.key,
      tempo:
        Number.isInteger(data.tempo) && data.tempo! >= 40 && data.tempo! <= 160
          ? data.tempo!
          : fallback.tempo,
      loop: data.loop === true,
      steps: readChordSteps(data.steps),
    };
  } catch {
    return fallback;
  }
}
export function saveListeningSettings(settings: ListeningSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The current workspace is still usable without storage.
  }
}
