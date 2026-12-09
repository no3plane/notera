import { memo } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties } from 'react';
import type { HalfTempoConflict } from './halfTempo';
import type { Measure } from './score';

interface WaveformMarksProps {
  wrapper: HTMLElement | null;
  duration: number;
  measures: Measure[];
  conflicts?: HalfTempoConflict[];
}

const overlay: CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 2,
  pointerEvents: 'none',
  overflow: 'hidden',
};

export const WaveformMarks = memo(function WaveformMarks({
  wrapper,
  duration,
  measures,
  conflicts,
}: WaveformMarksProps) {
  if (!wrapper || !duration) return null;
  return createPortal(
    <div style={overlay} aria-hidden="true">
      {measures.flatMap((measure) =>
        measure.beats.map((beat, index) => (
          <i
            key={beat.id}
            style={{
              position: 'absolute',
              insetBlock: 0,
              left: `${(beat.time / duration) * 100}%`,
              width: index === 0 ? 1.5 : 1,
              background: index === 0 ? 'rgba(45, 91, 66, .46)' : 'rgba(45, 91, 66, .18)',
            }}
          />
        )),
      )}
      {conflicts?.map(({ beat }) => (
        <i
          key={beat.id}
          style={{
            position: 'absolute',
            insetBlock: 0,
            left: `${(beat.time / duration) * 100}%`,
            borderInlineStart: '2px dashed #a85d35',
          }}
        />
      ))}
    </div>,
    wrapper,
  );
});
