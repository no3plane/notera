import { readChordSteps } from './harmony';
import type { ChordStep, KeyMode } from './harmony';

export const PROGRESSION_LIBRARY_KEY = 'notera.saved-progressions.v1';
export const PROGRESSION_NAME_LIMIT = 80;

export interface SavedProgression {
  readonly id: string;
  readonly name: string;
  readonly mode: KeyMode;
  readonly steps: readonly Readonly<ChordStep>[];
}

export function readSavedProgressions(): SavedProgression[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(PROGRESSION_LIBRARY_KEY) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.flatMap((item): SavedProgression[] => {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') return [];
      if (item.mode !== 'major' && item.mode !== 'minor') return [];
      const steps = readChordSteps(item.steps);
      const name = item.name.trim();
      return steps.length && name ? [{ id: item.id, name, mode: item.mode, steps }] : [];
    });
  } catch {
    return [];
  }
}

function writeLibrary(next: SavedProgression[]) {
  localStorage.setItem(PROGRESSION_LIBRARY_KEY, JSON.stringify(next));
  return next;
}

export function addSavedProgression(progression: Omit<SavedProgression, 'id'>) {
  const id = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const snapshot = { ...progression, id, steps: progression.steps.map((step) => ({ ...step })) };
  return writeLibrary([snapshot, ...readSavedProgressions()]);
}

export function deleteSavedProgression(id: string) {
  return writeLibrary(readSavedProgressions().filter((item) => item.id !== id));
}
