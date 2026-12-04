import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Icon } from '../../components/Icon';
import { toneNames } from './harmony';
import type { ListeningChord } from './harmony';

interface ChordScoreProps {
  chords: ListeningChord[];
  selected: number | null;
  sounding: number;
  onSelect: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}

interface PointerDrag {
  id: number;
  from: number;
  x: number;
  y: number;
  moved: boolean;
  to: number | null;
}
interface DropPosition {
  from: number;
  to: number | null;
}

export function ChordScore({
  chords,
  selected,
  sounding,
  onSelect,
  onMove,
  onRemove,
}: ChordScoreProps) {
  const score = useRef<HTMLDivElement>(null);
  const pointer = useRef<PointerDrag | null>(null);
  const ignorePointerClick = useRef(false);
  const [drop, setDrop] = useState<DropPosition | null>(null);

  function startDrag(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.isPrimary || event.button !== 0) return;
    ignorePointerClick.current = false;
    if (chords.length < 2) return;
    pointer.current = {
      id: event.pointerId,
      from: index,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      to: null,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function dropIndex(event: PointerEvent<HTMLDivElement>, previous: number | null) {
    const { clientX: x, clientY: y } = event;
    const card = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-chord-index]');
    if (card && score.current?.contains(card)) return Number(card.dataset.chordIndex);
    if (previous === null) return null;
    const bounds = score.current
      ?.querySelector(`[data-chord-index="${previous}"]`)
      ?.getBoundingClientRect();
    // Let the visible insertion line in the gap accept the same drop as its card.
    const gap = 6;
    return bounds &&
      x >= bounds.left - gap &&
      x <= bounds.right + gap &&
      y >= bounds.top - gap &&
      y <= bounds.bottom + gap
      ? previous
      : null;
  }

  function trackDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = pointer.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.moved = true;
    drag.to = dropIndex(event, drag.to);
    const { from, to } = drag;
    setDrop((current) => (current?.to === to ? current : { from, to }));
  }

  function endDrag(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const drag = pointer.current;
    if (!drag || drag.id !== event.pointerId) return;
    pointer.current = null;
    if (!drag.moved) return;
    ignorePointerClick.current = true;
    setDrop(null);
    if (cancelled) return;
    const to = dropIndex(event, drag.to);
    if (to !== null && to !== drag.from) onMove(drag.from, to);
  }

  function focusStep(index: number) {
    const button = score.current?.querySelector<HTMLButtonElement>(
      `[data-chord-index="${index}"] .listening-score-step`,
    );
    (button ?? score.current)?.focus();
  }

  function remove(index: number) {
    focusStep(Math.min(index, chords.length - 2));
    onRemove(index);
  }

  function onStepKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Delete') {
      event.preventDefault();
      remove(index);
      return;
    }
    if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const to = index + (event.key === 'ArrowLeft' ? -1 : 1);
    if (to < 0 || to >= chords.length) return;
    onMove(index, to);
    focusStep(to);
  }

  return (
    <div
      className="listening-score"
      aria-label="已拼接的和弦"
      ref={score}
      tabIndex={-1}
      onPointerMove={trackDrag}
      onPointerUp={endDrag}
      onPointerCancel={(event) => endDrag(event, true)}
      onPointerLeave={(event) => endDrag(event, true)}
      onLostPointerCapture={(event) => endDrag(event, true)}
    >
      {!chords.length && <p>点下方的「＋」加入和弦。</p>}
      {chords.length > 0 && (
        <ol aria-label="和弦顺序" data-drag-active={drop ? true : undefined}>
          {chords.map((chord, index) => {
            const receiving = drop?.to === index && drop.from !== index;
            return (
              <li
                key={index}
                data-chord-index={index}
                data-selected={index === selected}
                data-drag-origin={drop?.from === index ? true : undefined}
                data-drop-edge={receiving ? (drop.from < index ? 'after' : 'before') : undefined}
              >
                <button
                  type="button"
                  className={`listening-score-step${sounding === index ? ' is-sounding' : ''}`}
                  aria-label={`第 ${index + 1} 个和弦 ${chord.symbol}`}
                  aria-pressed={index === selected}
                  aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete"
                  title={toneNames(chord)}
                  onPointerDown={(event) => startDrag(event, index)}
                  onKeyDown={(event) => onStepKeyDown(event, index)}
                  onClick={(event) => {
                    if (event.detail > 0 && ignorePointerClick.current) return;
                    onSelect(index);
                  }}
                >
                  <small>{chord.roman}</small>
                  <strong>{chord.symbol}</strong>
                </button>
                <button
                  type="button"
                  className="listening-score-delete"
                  aria-label={`删除第 ${index + 1} 个和弦 ${chord.symbol}`}
                  title="删除和弦"
                  onClick={() => remove(index)}
                >
                  <Icon name="close" />
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
