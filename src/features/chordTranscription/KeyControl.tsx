import { useEffect, useRef, useState } from 'react';
import { runAudioAnalysis } from './audioAnalysis';

const roots = [
  'C',
  'C♯',
  'D♭',
  'D',
  'D♯',
  'E♭',
  'E',
  'F',
  'F♯',
  'G♭',
  'G',
  'G♯',
  'A♭',
  'A',
  'A♯',
  'B♭',
  'B',
];

interface Props {
  audio: AudioBuffer | null;
  value?: string;
  onChange: (key: string) => void;
}

export function KeyControl({ audio, value, onChange }: Props) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [visible, setVisible] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setState('idle');
    setVisible(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [audio]);

  function toggle() {
    setVisible(!visible);
    if (!visible && (!value || state === 'failed')) void detect();
  }

  async function detect() {
    if (!audio || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('busy');
    try {
      const key = await runAudioAnalysis<string>(
        audio,
        controller.signal,
        () => {},
        () => new Worker(new URL('./key.worker.ts', import.meta.url), { type: 'module' }),
        '调性识别失败',
      );
      if (!controller.signal.aborted) {
        setState('idle');
        onChange(key);
      }
    } catch {
      if (!controller.signal.aborted) setState('failed');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function choose(key: string) {
    request.current?.abort();
    request.current = null;
    setState('idle');
    if (key === 'detect') void detect();
    else onChange(key);
  }

  const selected = value?.replace('#', '♯').replace('b', '♭') ?? '';
  const label =
    state === 'busy'
      ? '识别中…'
      : state === 'failed'
        ? selected
          ? '识别失败，保留 ' + selected
          : '识别失败'
        : selected || '选择调性';
  const hint = visible ? '隐藏调性' : '显示调性';

  return (
    <div className="song-key-control" data-visible={visible}>
      <button
        className="song-key-trigger"
        type="button"
        disabled={!audio && !value}
        aria-expanded={visible}
        aria-label={hint}
        title={hint}
        onClick={toggle}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
        >
          {visible ? (
            <>
              <path d="M2 10C6 4.4 14 4.4 18 10C14 15.6 6 15.6 2 10Z" />
              <circle cx="10" cy="10" r="2.15" fill="currentColor" stroke="none" />
            </>
          ) : (
            <path d="M2 7.5C5.8 13.2 14.2 13.2 18 7.5M5 10.4l-1.6 2M10 11.8v2.6m5-4 1.6 2" />
          )}
        </svg>
        {!visible && '调性'}
      </button>
      {visible && (
        <label className="song-key-edit" title="手动修改调性">
          <span role="status" aria-busy={state === 'busy'}>
            {label}
          </span>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
          <select
            aria-label="手动修改调性"
            value={state === 'idle' ? selected : ''}
            onChange={(event) => choose(event.currentTarget.value)}
          >
            <option value="" disabled>
              {state === 'idle' ? '选择调性' : '手动选择调性'}
            </option>
            <option value="detect" disabled={!audio || state === 'busy'}>
              重新自动识别
            </option>
            {['大调', '小调'].map((mode) => (
              <optgroup key={mode} label={mode}>
                {roots.map((root) => (
                  <option key={root} value={root + ' ' + mode}>
                    {root}
                    {mode}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
