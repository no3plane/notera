import { createPortal } from 'react-dom';
import { MelodyPractice, type Practice } from './MelodyPractice';
import { useId, useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from './projects';
import { formatTime } from './score';

type Selection = NonNullable<Project['lyrics']>;
interface Match extends Selection {
  duration: number;
  id: number;
}
export function parseLrc(lrc: string) {
  const offset = Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000;
  return lrc
    .split(/\r?\n/)
    .flatMap((line) => {
      const timestamps = /\[(\d+):([0-5]\d(?:\.\d+)?)\]/g;
      const text = line.replace(timestamps, '').trim();
      return Array.from(line.matchAll(timestamps), (m) => ({
        text,
        time: Number(m[1]) * 60 + Number(m[2]) - offset,
      }));
    })
    .sort((a, b) => a.time - b.time);
}
function candidates(data: unknown): Match[] {
  if (!Array.isArray(data)) throw Error();
  return data.flatMap((row) => {
    if (
      typeof row?.syncedLyrics !== 'string' ||
      !Number.isFinite(row.duration) ||
      !parseLrc(row.syncedLyrics).some((line) => line.text)
    )
      return [];
    return [
      {
        id: row.id,
        duration: row.duration,
        label: [row.trackName, row.artistName, row.albumName].filter(Boolean).join(' · '),
        lrc: row.syncedLyrics,
        shift: 0,
      },
    ];
  });
}

export function LyricsPanel({
  name,
  saved,
  save,
  time,
  duration,
  seek,
  practice,
}: {
  name: string;
  saved?: Selection;
  save: (value: Selection) => void;
  time: number;
  duration: number;
  practice?: Practice;
  seek: (t: number) => void;
}) {
  const [query, setQuery] = useState(name.replace(/\s+-\s+/g, ' '));
  const [results, setResults] = useState<Match[]>([]);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<Selection & { id?: number }>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function search() {
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setResults([]);
    setMessage('');
    setPreview(undefined);
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(
        'https://lrclib.net/api/search?' + new URLSearchParams({ q: query.trim() }),
        { signal: controller.signal, referrerPolicy: 'no-referrer' },
      );
      if (!response.ok) throw Error();
      const list = candidates(await response.json());
      list.sort((a, b) => Math.abs(a.duration - duration) - Math.abs(b.duration - duration));
      setResults(list);
      setMessage(
        list.length
          ? '找到 ' + list.length + ' 个同步版本，点选后跟随原曲预览。'
          : '没找到同步歌词，试试只搜歌名或去掉版本说明。',
      );
    } catch {
      setMessage('暂时无法搜索 LRCLIB，请检查网络或稍后重试。');
    } finally {
      clearTimeout(timeout);
      setPending(false);
    }
  }
  const current = preview ?? saved;
  const melody = !!practice;
  const [expanded, setExpanded] = useState(melody && !saved);
  const settingsId = useId();
  const [simplified, setSimplified] = useState(true);
  const [convert, setConvert] = useState<(text: string) => string>();
  const [failed, setFailed] = useState(false);
  const original = useMemo(() => parseLrc(current?.lrc ?? ''), [current?.lrc]);
  const hasChinese = useMemo(
    () => original.some((line) => /\p{Script=Han}/u.test(line.text)),
    [original],
  );
  const loadDictionary = (expanded || melody) && simplified && hasChinese && !convert;
  useEffect(() => {
    if (!loadDictionary) return;
    let cancelled = false;
    setFailed(false);
    import('./simplifyLyrics').then(
      ({ simplifyLyrics }) => {
        if (!cancelled) setConvert(() => simplifyLyrics);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [loadDictionary]);
  const lines = useMemo(
    () =>
      simplified && convert && hasChinese
        ? original.map((line) => ({ ...line, text: convert(line.text) }))
        : original,
    [original, simplified, convert, hasChinese],
  );
  const shift = current?.shift ?? 0;
  let active = -1;
  while (active + 1 < lines.length && lines[active + 1].time + shift / 1000 <= time) active++;
  const start = Math.max(0, Math.min(active - 1, lines.length - 3));
  const settings = (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={settingsId}
      onClick={() => {
        setExpanded(!expanded);
        setPreview(undefined);
      }}
    >
      {melody ? '歌词' : '同步歌词'}
    </button>
  );
  return (
    <>
      {practice?.tools ? createPortal(settings, practice.tools) : settings}
      {(!saved || expanded) && practice?.songTitle}
      <div className="song-lyrics" id={settingsId} hidden={!expanded}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!pending && query.trim()) void search();
          }}
        >
          <input
            type="search"
            aria-label="歌名或歌手"
            placeholder="歌名或歌手"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button disabled={pending || !query.trim()}>{pending ? '搜索中…' : '搜索歌词'}</button>
        </form>
        <small>仅向 LRCLIB 发送搜索词，音频留在本机。</small>
        <p role="status">{message}</p>
        {results.length > 0 && (
          <div className="lyric-results">
            {results.map((match) => (
              <button
                key={match.id}
                aria-pressed={preview?.id !== undefined && preview.id === match.id}
                onClick={() => setPreview(match)}
              >
                <span>{match.label}</span>
                <small>
                  {formatTime(match.duration)}{' '}
                  {duration > 0
                    ? ' · 相差 ' + Math.abs(match.duration - duration).toFixed(1) + ' 秒'
                    : ''}
                </small>
              </button>
            ))}
          </div>
        )}
        {current && (
          <>
            <div className="lyric-version">
              <span>
                {preview ? '预览中' : '已采用'} · {current.label}
              </span>
              {hasChinese && (
                <select
                  aria-label="歌词显示"
                  value={simplified ? 'cn' : 'original'}
                  onChange={(e) => setSimplified(e.target.value === 'cn')}
                >
                  <option value="cn">简体</option>
                  <option value="original">原文</option>
                </select>
              )}
            </div>
            {loadDictionary && failed && (
              <p role="alert">简体词典加载失败，暂时显示原文。切回简体可重试。</p>
            )}
            <div className="lyric-lines">
              {lines.slice(start, start + 3).map((line, i) => (
                <button
                  key={start + i}
                  aria-current={start + i === active ? 'time' : undefined}
                  onClick={() => seek(Math.max(0, Math.min(duration, line.time + shift / 1000)))}
                >
                  {line.text || '♪'}
                </button>
              ))}
            </div>
            <div className="lyric-actions">
              <button onClick={() => setPreview({ ...current, shift: shift - 100 })}>
                提前 0.1 秒
              </button>
              <output>{(shift / 1000).toFixed(1)} 秒</output>
              <button onClick={() => setPreview({ ...current, shift: shift + 100 })}>
                延后 0.1 秒
              </button>
              {preview && (
                <>
                  <button
                    onClick={() => {
                      const same = saved?.lrc === current.lrc;
                      if (
                        !same &&
                        saved?.notes &&
                        Object.keys(saved.notes).length &&
                        !window.confirm('更换歌词会清除原来逐字填写的简谱，确定更换吗？')
                      )
                        return;
                      save({
                        ...(same ? saved : {}),
                        label: current.label,
                        lrc: current.lrc,
                        shift,
                        ...(current.timings ? { timings: current.timings } : {}),
                      });
                      if (melody) setExpanded(false);
                      setPreview(undefined);
                      setResults([]);
                      setMessage('');
                    }}
                  >
                    采用此版
                  </button>
                  <button onClick={() => setPreview(undefined)}>取消预览</button>
                </>
              )}
            </div>
          </>
        )}
      </div>
      {melody && !saved && !expanded && (
        <p className="transcription-feedback">点击「歌词」查找同步歌词。</p>
      )}
      {practice && saved && !expanded && (
        <MelodyPractice
          key={saved.lrc}
          practice={practice}
          duration={duration}
          time={time}
          lines={lines}
          shift={shift}
          notes={saved.notes}
          saveNotes={(notes) => save({ ...saved, notes })}
          timings={saved.timings}
          adjust={(timings) => save({ ...saved, timings })}
        />
      )}
    </>
  );
}
