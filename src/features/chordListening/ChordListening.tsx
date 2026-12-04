import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ChordScore } from './ChordScore';
import { PlayIcon, ProgressionLibrary, SaveProgressionDialog } from './ProgressionLibrary';
import {
  COMPOSER_LIMIT,
  DEGREES,
  KEY_MODE_LABELS,
  LISTENING_KEYS,
  QUALITY_OPTIONS,
  listeningKeyInMode,
  readListeningSettings,
  resolveChords,
  saveListeningSettings,
  toneNames,
} from './harmony';
import type { ChordStep, KeyMode, ListeningChord, ListeningKey, ListeningQuality } from './harmony';
import {
  addSavedProgression,
  deleteSavedProgression,
  PROGRESSION_LIBRARY_KEY,
  readSavedProgressions,
} from './savedProgressions';
import type { SavedProgression } from './savedProgressions';
import { useChordPlayback } from './useChordPlayback';
import './chordListening.css';

export default function ChordListening({
  notify,
  embedded = false,
}: {
  notify: (message: string) => void;
  embedded?: boolean;
}) {
  const [settings, setSettings] = useState(readListeningSettings);
  const { key, mode, tempo, loop, steps } = settings;
  const [library, setLibrary] = useState(readSavedProgressions);
  const [panel, setPanel] = useState<'save' | 'library' | null>(null);
  const [quality, setQuality] = useState<ListeningQuality>('triad');
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<ListeningChord | null>(null);
  const { playback, play, stop } = useChordPlayback(notify);
  const composer = resolveChords(key, mode, steps);
  const defaultName =
    composer
      .slice(0, 8)
      .map((chord) => chord.roman)
      .join('–') + (composer.length > 8 ? '…' : '');
  const palette = resolveChords(
    key,
    mode,
    DEGREES.map((degree) => ({ degree, quality })),
  );
  const seconds = 120 / tempo;
  const composing = playback?.source === 'composer';
  const playingSaved = playback?.source.startsWith('saved:') ? playback.source.slice(6) : null;
  const sounding = composing
    ? playback.index
    : composer.findIndex((_, index) => playback?.source === `step-${index}`);
  const full = steps.length >= COMPOSER_LIMIT;
  const Heading = embedded ? 'h2' : 'h1';
  const PaletteHeading = embedded ? 'h3' : 'h2';

  useEffect(() => saveListeningSettings(settings), [settings]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === PROGRESSION_LIBRARY_KEY || event.key === null)
        setLibrary(readSavedProgressions());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function changeKey(value: string) {
    const [nextMode, nextKey] = value.split(':') as [KeyMode, ListeningKey];
    stop();
    setPreview(null);
    setSettings((current) => ({ ...current, key: nextKey, mode: nextMode }));
  }

  function updateSteps(next: ChordStep[], nextSelected: number | null) {
    stop();
    setPreview(null);
    setSettings((current) => ({ ...current, steps: next }));
    setSelected(nextSelected);
  }

  function move(from: number, to: number) {
    const selectedStep = selected === null ? null : steps[selected];
    const next = [...steps];
    const [step] = next.splice(from, 1);
    next.splice(to, 0, step);
    updateSteps(next, selectedStep ? next.indexOf(selectedStep) : null);
  }

  function remove(index: number) {
    const next = steps.filter((_, position) => position !== index);
    if (selected === null || !next.length) updateSteps(next, null);
    else if (selected === index) updateSteps(next, Math.min(index, next.length - 1));
    else updateSteps(next, selected > index ? selected - 1 : selected);
  }

  function audition(chord: ListeningChord, source: string) {
    setPreview(chord);
    void play(source, [chord], 1.15);
  }

  function playSequence(source: string, chords: ListeningChord[], repeat = loop) {
    setPreview(null);
    if (playback?.source === source) stop();
    else void play(source, chords, seconds, { loop: repeat });
  }

  function saveProgression(name: string) {
    try {
      setLibrary(addSavedProgression({ name: name.trim() || defaultName, mode, steps }));
    } catch {
      return false;
    }
    notify('已存入「我的进行」。');
    return true;
  }

  function removeProgression(id: string) {
    try {
      setLibrary(deleteSavedProgression(id));
    } catch {
      return false;
    }
    if (id === playingSaved) stop();
    notify('进行已删除。');
    return true;
  }

  function loadProgression(entry: SavedProgression) {
    stop();
    setPreview(null);
    setSelected(null);
    setSettings((current) => ({
      ...current,
      key: listeningKeyInMode(current.key, current.mode, entry.mode),
      mode: entry.mode,
      steps: entry.steps.map((step) => ({ ...step })),
    }));
  }

  return (
    <div className="listening-workspace">
      <header className="listening-header">
        <Heading>和弦试听</Heading>
        <div className="listening-library-actions">
          <button
            type="button"
            className="progression-text-action"
            disabled={!steps.length}
            aria-haspopup="dialog"
            onClick={() => setPanel('save')}
          >
            保存这条
          </button>
          <button
            type="button"
            className="progression-text-action"
            aria-haspopup="dialog"
            onClick={() => setPanel('library')}
          >
            我的进行
          </button>
        </div>
      </header>

      <section className="listening-panel listening-composer" aria-label="自由拼接">
        <div className="listening-transport">
          <button
            type="button"
            className="listening-primary"
            disabled={!steps.length}
            onClick={() => playSequence('composer', composer)}
          >
            <PlayIcon playing={composing} />
            {composing ? '停止' : '播放拼接'}
          </button>
          <label className="listening-loop">
            <input
              type="checkbox"
              checked={loop}
              onChange={(event) => {
                stop();
                setSettings({ ...settings, loop: event.target.checked });
              }}
            />
            循环
          </label>
          <select
            aria-label="调性"
            value={`${mode}:${key}`}
            onChange={(event) => changeKey(event.target.value)}
          >
            {(['major', 'minor'] as const).map((keyMode) => (
              <optgroup key={keyMode} label={KEY_MODE_LABELS[keyMode]}>
                {LISTENING_KEYS[keyMode].map(([label]) => (
                  <option key={label} value={`${keyMode}:${label}`}>
                    {label} {KEY_MODE_LABELS[keyMode]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <label>
            <span className="listening-sr-only">速度</span>
            <select
              aria-label="速度"
              value={tempo}
              onChange={(event) => {
                stop();
                setSettings({ ...settings, tempo: Number(event.target.value) });
              }}
            >
              {Array.from(new Set([60, 75, 90, 105, 120, 150, tempo]))
                .sort((a, b) => a - b)
                .map((value) => (
                  <option key={value} value={value}>
                    {value} BPM
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="listening-composition">
          <ChordScore
            chords={composer}
            selected={selected}
            sounding={sounding}
            onSelect={(index) => {
              setSelected(index);
              audition(composer[index], `step-${index}`);
            }}
            onMove={move}
            onRemove={remove}
          />
          {composer.length > 0 && (
            <button type="button" className="listening-clear" onClick={() => updateSteps([], null)}>
              清空
            </button>
          )}
        </div>
        <div className="listening-palette">
          <div className="listening-palette-heading">
            <PaletteHeading>各级和弦</PaletteHeading>
            <select
              aria-label="单个和弦类型"
              value={quality}
              onChange={(event) => {
                stop();
                setPreview(null);
                setQuality(event.target.value as ListeningQuality);
              }}
            >
              <optgroup label="跟随当前调式">
                <option value="triad">调内三和弦</option>
                <option value="seventh">调内七和弦</option>
              </optgroup>
              <optgroup label="为各级根音指定类型">
                {QUALITY_OPTIONS.map((option) => (
                  <option key={option.quality} value={option.quality}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="listening-keys">
            {palette.map((chord) => {
              const source = `degree-${chord.degree}`;
              return (
                <div
                  className={playback?.source === source ? 'is-sounding' : undefined}
                  key={chord.degree}
                >
                  <button
                    type="button"
                    className="listening-key"
                    aria-label={`试听 ${chord.degree} 级 ${chord.symbol}`}
                    title={toneNames(chord)}
                    onClick={() => audition(chord, source)}
                  >
                    <small>{chord.roman}</small>
                    <strong>{chord.symbol}</strong>
                  </button>
                  <div className="listening-key-actions">
                    <button
                      type="button"
                      className="listening-add"
                      disabled={full}
                      aria-label={`加入 ${chord.degree} 级 ${chord.symbol}`}
                      title="加入拼接"
                      onClick={() =>
                        updateSteps([...steps, { degree: chord.degree, quality }], steps.length)
                      }
                    >
                      <span aria-hidden="true">＋</span>
                    </button>
                    <button
                      type="button"
                      className="listening-replace"
                      disabled={selected === null}
                      aria-label={`用 ${chord.degree} 级 ${chord.symbol} 替换选中和弦`}
                      title="替换选中的和弦"
                      onClick={() => {
                        if (selected === null) return;
                        const next = [...steps];
                        next[selected] = { degree: chord.degree, quality };
                        updateSteps(next, selected);
                      }}
                    >
                      <Icon name="replace" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="listening-preview" aria-live="polite">
            {selected === null
              ? '选中拼接区中的一格即可替换。'
              : `已选中第 ${selected + 1} 格 · ${composer[selected].symbol}`}
            {full && `（已达 ${COMPOSER_LIMIT} 个和弦）`}
          </p>
          {preview && (
            <p className="listening-preview" aria-live="polite">
              <strong>{preview.symbol}</strong>
              {toneNames(preview)}
            </p>
          )}
        </div>
      </section>
      {panel === 'save' && (
        <SaveProgressionDialog
          defaultName={defaultName}
          onDismiss={() => setPanel(null)}
          onSave={saveProgression}
        />
      )}
      {panel === 'library' && (
        <ProgressionLibrary
          entries={library}
          tonic={key}
          mode={mode}
          playingId={playingSaved}
          playingIndex={playback?.index ?? -1}
          onDismiss={() => {
            if (playingSaved) stop();
            setPanel(null);
          }}
          onPlay={(id, chords) => playSequence(`saved:${id}`, chords, false)}
          onLoad={loadProgression}
          onDelete={removeProgression}
        />
      )}
    </div>
  );
}
