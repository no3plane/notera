import { createPortal } from 'react-dom';
import { useNoteSound } from './useNoteSound';
import { NoteEntry, WrittenLine, type MelodyNotes } from './NoteEntry';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from './score';
export type Practice = {
  songTitle?: React.ReactNode;
  tools?: HTMLDivElement | null;
  songKey?: string;
  seek: (time: number) => void;
  playFrom: (time: number) => void;
  playing: boolean;
  toggle: () => void;
};
type Line = { time: number; text: string };
type Timing = Record<number, number>;

export function phrases(lines: Line[], shift: number, duration: number, timings: Timing) {
  const groups: Line[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last && last.time === line.time)
      last.text = [last.text, line.text].filter(Boolean).join(' / ');
    else groups.push({ ...line });
  }
  const points = groups.map((line, i) =>
    Math.max(0, Math.min(duration, (timings[i] ?? line.time) + shift / 1000)),
  );
  points.push(
    Math.min(duration, (timings[groups.length] ?? duration - shift / 1000) + shift / 1000),
  );
  return groups.flatMap(({ text }, key) =>
    text && points[key + 1] > points[key]
      ? [{ key, text, start: points[key], end: points[key + 1] }]
      : [],
  );
}

const precise = (n: number) =>
  formatTime(Math.round(n * 10) / 10) + '.' + (Math.round(n * 10) % 10);
const empty: Timing = {};
export function MelodyPractice({
  lines,
  time,
  duration,
  shift,
  timings = empty,
  notes,
  saveNotes,
  adjust,
  practice,
}: {
  lines: Line[];
  time: number;
  duration: number;
  shift: number;
  timings?: Timing;
  notes?: MelodyNotes;
  saveNotes: (notes: MelodyNotes) => void;
  adjust: (next: Timing) => void;
  practice: Practice;
}) {
  const { playFrom, playing } = practice;
  const sound = useNoteSound(practice.songKey);
  const rows = useMemo(
    () => phrases(lines, shift, duration, timings),
    [lines, shift, duration, timings],
  );
  const [editing, setEditing] = useState<number | null>(null);
  const [writing, setWriting] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  let index = -1;
  while (index + 1 < rows.length && rows[index + 1].start <= time) index++;
  const active = index >= 0 && time < rows[index].end ? index : -1;
  const focus = Math.min(rows.length - 1, writing ?? editing ?? Math.max(0, index));
  useLayoutEffect(() => {
    const parent = list.current;
    const el = parent?.querySelectorAll(':scope > button')[writing ?? active] as
      HTMLElement | undefined;
    if (!parent || !el || editing !== null) return;
    const top = el.offsetTop;
    if (
      top < parent.scrollTop + 24 ||
      top + el.offsetHeight > parent.scrollTop + parent.clientHeight - 32
    )
      parent.scrollTop = Math.max(0, top - parent.clientHeight * 0.38);
  }, [writing === null ? active : writing, editing, writing]);
  if (!rows.length)
    return (
      <>
        {practice.songTitle}
        <p>当前音频范围内没有可练习的歌词。</p>
      </>
    );
  function jump(i: number) {
    if (!rows[i]) return;
    setEditing(null);
    if (writing !== null) setWriting(i);
    playFrom(rows[i].start);
  }
  const row = rows[focus] ?? rows[0];
  function nudge(end: boolean, by: number) {
    const key = row.key + Number(end);
    const value = Math.round(((end ? row.end : row.start) + by) * 100) / 100;
    const previous = rows[focus - 1],
      next = rows[focus + 1];
    const min = end
      ? row.start + 0.1
      : previous
        ? previous.key + 1 === row.key
          ? previous.start + 0.1
          : previous.end
        : 0;
    const max = end
      ? next
        ? row.key + 1 === next.key
          ? next.end - 0.1
          : next.start
        : duration
      : row.end - 0.1;
    if (value < min || value > max) return;
    adjust({ ...timings, [key]: value - shift / 1000 });
    if (!end && !playing) practice.seek(value);
  }
  const actions = (
    <div className="phrase-tools">
      <button
        aria-expanded={editing !== null}
        onClick={() => {
          setWriting(null);
          setEditing(editing === null ? focus : null);
        }}
      >
        微调
      </button>
      <button
        className="note-start"
        aria-pressed={writing !== null}
        onClick={() => {
          setEditing(null);
          setWriting(writing === null ? focus : null);
        }}
      >
        {writing === null ? '记谱' : '完成'}
      </button>
    </div>
  );
  return (
    <section className="melody" aria-label="旋律练习">
      {practice.tools ? createPortal(actions, practice.tools) : actions}
      {writing !== null && (
        <NoteEntry
          key={row.key}
          sound={sound}
          hasKey={!!practice.songKey}
          text={row.text}
          notes={notes?.[row.key]}
          toggle={practice.toggle}
          replay={() => playFrom(row.start)}
          close={() => setWriting(null)}
          change={(value) => {
            const all = { ...notes };
            if (value.some(Boolean)) all[row.key] = value;
            else delete all[row.key];
            saveNotes(all);
          }}
        />
      )}
      {editing !== null && (
        <div className="phrase-edit">
          <strong>第 {focus + 1} 句</strong>
          {['起点', '终点'].map((label, k) => (
            <span key={label}>
              {label}
              <button aria-label={label + '提前 0.1 秒'} onClick={() => nudge(!!k, -0.1)}>
                −
              </button>
              {precise(k ? row.end : row.start)}
              <button aria-label={label + '延后 0.1 秒'} onClick={() => nudge(!!k, 0.1)}>
                +
              </button>
            </span>
          ))}
          <button
            onClick={() => {
              const next = { ...timings };
              delete next[row.key];
              delete next[row.key + 1];
              adjust(next);
            }}
          >
            还原
          </button>
        </div>
      )}
      <div className="phrase-list" ref={list}>
        {practice.songTitle}
        {rows.map((r, i) => (
          <button
            key={r.key}
            aria-current={i === active ? 'time' : undefined}
            data-writing={writing === i}
            data-editing={editing === i}
            onClick={() => jump(i)}
          >
            <time>{formatTime(r.start)}</time>
            <WrittenLine text={r.text} notes={notes?.[r.key]} />
            {active === i && playing && <i aria-hidden="true" />}
          </button>
        ))}
      </div>
    </section>
  );
}
