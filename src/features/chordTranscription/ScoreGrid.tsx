import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import type { SongSection } from './projects';
import { formatTime, measureName } from './score';
import type { Beat, Measure } from './score';

interface ScoreGridProps {
  measures: Measure[];
  sections: SongSection[];
  beatsPerMeasure?: number;
  activeBeat: number | null;
  playing: boolean;
  previewing: boolean;
  onSelectBeat: (beat: Beat) => void;
  onToggleDownbeat: (beat: Beat) => void;
  onDeleteBeat: (beat: Beat) => void;
  onSeek: (time: number) => void;
  onChord: (id: number, chord: string) => void;
  onToggleSection: (time: number) => void;
  onRenameSection: (time: number, name: string) => void;
}

function sectionStartsFor(measures: Measure[], sections: SongSection[]) {
  const starts = new Map<number, SongSection>();
  if (!sections.length || !measures.length) return starts;

  starts.set(0, sections[0].time === 0 ? sections[0] : { time: 0, name: '' });
  let index = 1;
  for (const section of sections) {
    if (section.time === 0 || index >= measures.length) continue;
    while (
      index + 1 < measures.length &&
      Math.abs(measures[index + 1].start - section.time) <
        Math.abs(measures[index].start - section.time)
    )
      index += 1;

    const existing = starts.get(index);
    if (
      !existing ||
      Math.abs(measures[index].start - section.time) <
        Math.abs(measures[index].start - existing.time)
    )
      starts.set(index, section);
  }
  return starts;
}

export const ScoreGrid = memo(function ScoreGrid({
  measures,
  sections,
  beatsPerMeasure,
  activeBeat,
  playing,
  previewing,
  onSelectBeat,
  onToggleDownbeat,
  onDeleteBeat,
  onSeek,
  onChord,
  onToggleSection,
  onRenameSection,
}: ScoreGridProps) {
  const beatMenuPrefix = useId();
  const grid = useRef<HTMLDivElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const [lastSoughtMeasure, setLastSoughtMeasure] = useState<number | null>(null);
  const activeMeasure = measures.findIndex((measure) =>
    measure.beats.some((beat) => beat.id === activeBeat),
  );
  const currentMeasure =
    activeMeasure >= 0
      ? activeMeasure
      : measures.findIndex((measure) => measure.beats[0].id === lastSoughtMeasure);
  const groups = useMemo(() => {
    if (!measures.length) return [];
    const starts = sectionStartsFor(measures, sections);
    const boundaries = starts.size ? [...starts.keys()] : [0];
    return boundaries.map((start, index) => {
      const end = boundaries[index + 1] ?? measures.length;
      const first = measures[start].number;
      const last = measures[end - 1].number;
      const section = starts.get(start);
      return {
        start,
        end,
        range: first === last ? measureName(first) : `第 ${first}–${last} 小节`,
        name: section?.name || `第 ${index + 1} 段`,
        section,
      };
    });
  }, [measures, sections]);
  const currentSection = groups.find(({ end }) => currentMeasure < end)?.start;

  useLayoutEffect(() => {
    const index = pendingFocus.current;
    if (index === null) return;
    pendingFocus.current = null;
    grid.current
      ?.querySelector<HTMLElement>(`[data-measure-index="${index}"] .transcription-measure-head`)
      ?.focus({ preventScroll: true });
  }, [groups]);

  useEffect(() => {
    const list = navigation.current;
    const current = list?.querySelector('[aria-current="location"]');
    if (!list || !current) return;
    const bounds = current.getBoundingClientRect();
    const visible = list.getBoundingClientRect();
    if (bounds.top < visible.top) list.scrollTop += bounds.top - visible.top;
    else if (bounds.bottom > visible.bottom) list.scrollTop += bounds.bottom - visible.bottom;
  }, [currentSection, groups]);

  useEffect(() => {
    if (!playing || !grid.current || grid.current.contains(document.activeElement)) return;
    const measure = grid.current.querySelector(`[data-measure-index="${activeMeasure}"]`);
    const viewport = scrollArea.current;
    if (!measure || !viewport) return;
    const bounds = measure.getBoundingClientRect();
    const visible = viewport.getBoundingClientRect();
    const header = measure
      .closest('.transcription-section')
      ?.querySelector('.transcription-section-head');
    const top = visible.top + (header?.getBoundingClientRect().height ?? 0);
    if (bounds.bottom > visible.bottom || bounds.top < top) {
      viewport.scrollTop += bounds.top - top - 8;
    }
  }, [activeMeasure, playing, groups]);

  function seekToMeasure(measure: Measure) {
    setLastSoughtMeasure(measure.beats[0].id);
    onSeek(measure.start);
  }

  function jumpToSection(start: number) {
    const viewport = scrollArea.current;
    const section = grid.current?.querySelector(`[data-section-start="${start}"]`);
    if (viewport && section) {
      viewport.scrollTop +=
        section.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    }
    seekToMeasure(measures[start]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, beatId: number) {
    if (
      event.key !== 'Delete' ||
      previewing ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    onChord(beatId, '');
  }

  function renderMeasure(measure: Measure, index: number, startsSection: boolean) {
    const label = measureName(measure.number);
    return (
      <div key={measure.beats[0].id} className="transcription-measure" data-measure-index={index}>
        <div
          className="transcription-measure-toolbar"
          data-current={index === currentMeasure || undefined}
        >
          <div
            className="transcription-measure-head"
            role="button"
            tabIndex={0}
            aria-label={`跳到${label}`}
            onClick={() => seekToMeasure(measure)}
          >
            <span>{measure.number}</span>
          </div>
          {index > 0 && !startsSection && !previewing && (
            <button
              type="button"
              className="transcription-section-cut"
              aria-label={`在${label}前分段`}
              title="在本小节前分段"
              onClick={(event) => {
                if (event.detail === 0) pendingFocus.current = index;
                onToggleSection(measure.start);
              }}
            >
              <span>分段</span>
              <Icon name="flag" />
            </button>
          )}
        </div>
        <div
          className="transcription-beats"
          style={{
            gridTemplateColumns:
              beatsPerMeasure === undefined
                ? 'repeat(auto-fit, minmax(46px, 1fr))'
                : `repeat(${beatsPerMeasure}, minmax(0, 1fr))`,
          }}
        >
          {measure.beats.map((beat, beatIndex) => {
            const beatLabel = `${label}第 ${beatIndex + 1} 拍`;
            const menuId = `${beatMenuPrefix}-${beat.id}`;
            return (
              <div
                key={beat.id}
                className="transcription-beat"
                data-current={beat.id === activeBeat || undefined}
              >
                <input
                  value={beat.chord}
                  readOnly={previewing}
                  aria-label={`${beatLabel}和弦`}
                  aria-current={beat.id === activeBeat ? 'true' : undefined}
                  title={beat.chord || `${beat.time.toFixed(3)} 秒`}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="off"
                  onPointerDown={(event) => {
                    if (event.button === 0) onSelectBeat(beat);
                  }}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => onChord(beat.id, event.target.value)}
                  onKeyDown={(event) => onKeyDown(event, beat.id)}
                />
                {!previewing && (
                  <>
                    <button
                      type="button"
                      className="transcription-beat-menu-trigger"
                      tabIndex={-1}
                      aria-label={`${beatLabel}操作`}
                      popoverTarget={menuId}
                    >
                      <span aria-hidden="true">⋮</span>
                    </button>
                    <div id={menuId} popover="auto" className="transcription-beat-menu">
                      <button
                        type="button"
                        disabled={index === 0 && beatIndex === 0}
                        popoverTarget={menuId}
                        popoverTargetAction="hide"
                        onClick={() => onToggleDownbeat(beat)}
                      >
                        {beatIndex === 0 ? '取消该拍的重拍' : '设该拍为重拍'}
                      </button>
                      <button
                        type="button"
                        popoverTarget={menuId}
                        popoverTargetAction="hide"
                        onClick={() => onDeleteBeat(beat)}
                      >
                        删除该拍
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <>
      {groups.length > 1 && (
        <nav className="transcription-section-navigation" aria-label="段落导航" ref={navigation}>
          {groups.map(({ start, name, range, section }) => (
            <button
              key={section?.time ?? 0}
              type="button"
              aria-current={currentSection === start ? 'location' : undefined}
              onClick={() => jumpToSection(start)}
              title={name}
            >
              <span className="transcription-section-link-name">{name}</span>{' '}
              <span className="transcription-section-link-range">{range}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="transcription-grid-scroll" ref={scrollArea}>
        <div className="transcription-grid" ref={grid}>
          {groups.map(({ start, end, range, section }) => (
            <div
              className="transcription-section"
              key={section?.time ?? 0}
              data-section-start={start}
            >
              {section && (
                <div className="transcription-section-head">
                  <Icon name="flag" />
                  <input
                    key={section.time}
                    aria-label={`${range}的段落名称`}
                    defaultValue={section.name}
                    placeholder="未命名段落"
                    size={10}
                    readOnly={previewing}
                    onBlur={(event) => {
                      const field = event.currentTarget;
                      field.value = field.value.trim();
                      if (!previewing && field.value !== section.name) {
                        onRenameSection(section.time, field.value);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing || previewing) return;
                      if (event.key === 'Escape') event.currentTarget.value = section.name;
                      else if (event.key !== 'Enter') return;
                      event.preventDefault();
                      event.currentTarget.blur();
                    }}
                  />
                  <span>
                    {range} · {formatTime(measures[start].start)}
                  </span>
                  {start > 0 && !previewing && (
                    <button
                      type="button"
                      className="transcription-section-merge"
                      aria-label={`将${range}与上一段合并`}
                      onClick={(event) => {
                        if (event.detail === 0) pendingFocus.current = start;
                        onToggleSection(section.time);
                      }}
                    >
                      合并到上一段
                    </button>
                  )}
                </div>
              )}
              <div className="transcription-section-measures">
                {measures
                  .slice(start, end)
                  .map((measure, offset) =>
                    renderMeasure(measure, start + offset, Boolean(section && offset === 0)),
                  )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
});
