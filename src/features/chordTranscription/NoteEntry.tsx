import type { useNoteSound } from './useNoteSound';
import { memo, useLayoutEffect, useRef, useState } from 'react';

export type MelodyNotes = Record<number, string[]>;

export function validNotes(notes: MelodyNotes) {
  return (
    !!notes &&
    typeof notes === 'object' &&
    !Array.isArray(notes) &&
    Object.values(notes).every(
      (row) =>
        Array.isArray(row) &&
        row.every((cell) => typeof cell === 'string' && /^(?:[1-7][',]?)*$/.test(cell)),
    )
  );
}

// A Chinese character or a whole Latin word gets one slot. Preserve punctuation in place.
export function syllables(text: string) {
  let slot = 0;
  return (
    text.match(/\p{Script=Han}|[\p{Script=Latin}\p{M}]+(?:['’][\p{Script=Latin}\p{M}]+)*|./gu) ?? []
  ).map((label) => ({ label, index: /[\p{L}\p{N}]/u.test(label) ? slot++ : -1 }));
}
function notation(value = '') {
  return value.replaceAll("'", '\u0307').replaceAll(',', '\u0323');
}
export const WrittenLine = memo(function WrittenLine({
  text,
  notes,
}: {
  text: string;
  notes?: string[];
}) {
  if (!notes?.some(Boolean)) return <span>{text}</span>;
  return (
    <span className="note-words">
      {syllables(text).map(({ label, index }, i) =>
        index < 0 ? (
          <span key={i}>{label}</span>
        ) : (
          <span key={i} className="note-word">
            <b>{notation(notes[index]) || '·'}</b>
            {label}
          </span>
        ),
      )}
    </span>
  );
});

export function NoteEntry({
  text,
  notes = [],
  change,
  close,
  toggle,
  replay,
  sound,
  hasKey,
}: {
  text: string;
  notes?: string[];
  change: (value: string[]) => void;
  close: () => void;
  toggle: () => void;
  replay: () => void;
  sound: ReturnType<typeof useNoteSound>;
  hasKey: boolean;
}) {
  const words = syllables(text);
  const count = words.filter((w) => w.index >= 0).length;
  const [cursor, setCursor] = useState(() =>
    Math.max(0, words.find((w) => w.index >= 0 && !notes[w.index])?.index ?? 0),
  );
  const [append, setAppend] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    panel.current?.focus({ preventScroll: true });
    return sound.stop;
  }, [sound.stop]);
  function move(index: number) {
    setCursor(Math.max(0, Math.min(index, count - 1)));
    setLast(null);
    setAppend(false);
  }
  function preview(index: number) {
    if (index < 0 || index >= count) return;
    move(index);
    void sound.previewCell(notes[index]);
  }
  function write(index: number, value: string) {
    if (index < 0 || index >= count) return;
    const copy = [...notes];
    while (copy.length <= index) copy.push('');
    copy[index] = value;
    change(copy);
  }
  function input(digit: string, shift = false) {
    const index = shift ? (last ?? cursor) : cursor;
    if (index >= count) return;
    write(index, (shift || append ? (notes[index] ?? '') : '') + digit);
    void sound.playNote(Number(digit));
    setLast(index);
    if (!shift && !append) setCursor(Math.min(count, index + 1));
    panel.current?.focus({ preventScroll: true });
  }
  function octave(step: number) {
    const index = last ?? cursor;
    const value = notes[index];
    if (!value) return;
    const old = value.endsWith("'") ? 1 : value.endsWith(',') ? -1 : 0;
    const digit = Number(value.replace(/[',]$/, '').slice(-1));
    void sound.playNote(digit, Math.sign(old + step));
    write(index, value.replace(/[',]$/, '') + (old + step > 0 ? "'" : old + step < 0 ? ',' : ''));
  }
  function erase() {
    const index = last ?? (cursor === count || !notes[cursor] ? cursor - 1 : cursor);
    if (index < 0) return;
    const value = (notes[index] ?? '').replace(/[1-7][',]?$/, '');
    write(index, value);
    move(index);
    if (value) setAppend(true);
  }
  function advance() {
    if (cursor >= count) return;
    setCursor(cursor + 1);
    setLast(null);
    setAppend(false);
  }
  return (
    <div
      className="note-entry"
      aria-label="简谱输入"
      role="group"
      tabIndex={-1}
      ref={panel}
      onClick={() => panel.current?.focus({ preventScroll: true })}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
        const digit = e.code.match(/^(?:Digit|Numpad)([0-7])$/)?.[1] ?? e.key;
        if (/^[1-7]$/.test(digit)) input(digit, e.shiftKey);
        else if (digit === '0') advance();
        else if (e.key === 'ArrowRight') preview(cursor + 1);
        else if (e.key === 'ArrowLeft') preview(cursor - 1);
        else if (e.key === 'ArrowUp') octave(1);
        else if (e.key === 'ArrowDown') octave(-1);
        else if (e.key === 'Backspace') erase();
        else if (e.key === 'Delete') write(cursor, '');
        else if (e.key === 'Escape') close();
        else if (e.target !== panel.current && (e.key === 'Enter' || e.key === ' ')) return;
        else if (e.key === ' ') {
          if (!e.repeat) toggle();
        } else return;
        e.preventDefault();
      }}
    >
      <div className="note-words">
        {words.map(({ label, index }, i) =>
          index < 0 ? (
            <span key={i}>{label}</span>
          ) : (
            <button
              key={i}
              aria-label={label + '，第' + (index + 1) + '格'}
              aria-pressed={cursor === index}
              onClick={() => {
                preview(index);
                panel.current?.focus({ preventScroll: true });
              }}
            >
              <b>{notation(notes[index]) || '·'}</b>
              {label}
            </button>
          ),
        )}
      </div>
      <div className="note-keys">
        {Array.from('1234567', (digit) => (
          <button key={digit} disabled={!append && cursor >= count} onClick={() => input(digit)}>
            {digit}
          </button>
        ))}
      </div>
      <div className="note-controls">
        <button onClick={replay}>重听</button>
        <button
          aria-pressed={sound.enabled}
          aria-label="输入发声"
          onClick={sound.toggleSound}
          title={hasKey ? '按歌曲调性发声' : '默认 1=C，点击上方调性识别歌曲'}
        >
          {sound.enabled ? '发声开' : '发声关'}
        </button>
        <button
          aria-pressed={append}
          onClick={() => {
            if (!append) setCursor(last ?? Math.min(cursor, count - 1));
            else setCursor(Math.min(count, cursor + 1));
            setAppend(!append);
          }}
        >
          一字多音
        </button>
        <button aria-label="降低八度" onClick={() => octave(-1)}>
          低八度
        </button>
        <button aria-label="升高八度" onClick={() => octave(1)}>
          高八度
        </button>
        <button onClick={erase}>退格</button>
        <button disabled={cursor >= count} onClick={advance}>
          跳过
        </button>
      </div>
      {sound.enabled && (sound.failed || !hasKey) && (
        <div className="note-sound-hint" role="status">
          {sound.failed
            ? '钢琴音色暂不可用，可继续记谱。'
            : '默认 1=C，点击上方「调性」可识别歌曲。'}
        </div>
      )}
      <small>1–7 填音　0 跳过　Shift + 数字 追加　← → 试听　↑ ↓ 八度　空格 播放 / 暂停</small>
    </div>
  );
}
