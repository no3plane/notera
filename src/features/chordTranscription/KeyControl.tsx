import { useEffect, useRef, useState } from 'react';
import { runAudioAnalysis } from './audioAnalysis';

interface Props {
  audio: AudioBuffer | null;
  value?: string;
  onChange: (key: string) => void;
}

export function KeyControl({ audio, value, onChange }: Props) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [hold, setHold] = useState<number | string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setState('idle');
    setHold(null);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [audio]);

  useEffect(() => {
    const hide = () => setHold(null);
    window.addEventListener('blur', hide);
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  function begin(input: number | string) {
    if (hold !== null) return;
    setHold(input);
    if (!value) void detect();
  }

  function release(input: number | string) {
    setHold((current) => (current === input ? null : current));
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
      if (!controller.signal.aborted) onChange(key);
    } catch {
      if (!controller.signal.aborted) setState('failed');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const label = value || (state === 'failed' ? '识别失败' : '识别中…');
  const hint = state === 'failed' ? '按住重试调性识别' : '按住看调性';

  return (
    <button
      className="song-key-trigger"
      type="button"
      disabled={!audio && !value}
      data-held={hold !== null}
      aria-busy={state === 'busy'}
      aria-label={hold === null ? hint : label}
      onPointerDown={(event) => {
        if (event.button !== 0 || event.isPrimary === false) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        begin(event.pointerId);
      }}
      onPointerUp={(event) => release(event.pointerId)}
      onPointerCancel={(event) => release(event.pointerId)}
      onLostPointerCapture={(event) => release(event.pointerId)}
      onContextMenu={(event) => event.preventDefault()}
      onBlur={() => setHold(null)}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) begin(event.key);
      }}
      onKeyUp={(event) => release(event.key)}
    >
      {hold === null ? (
        <>
          <svg
            aria-hidden="true"
            width="15"
            height="15"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinecap="round"
          >
            <path d="M2 7.5C5.8 13.2 14.2 13.2 18 7.5" />
            <path d="m5 10.4-1.6 2M10 11.8v2.6m5-4 1.6 2" />
          </svg>
          调性
        </>
      ) : (
        label
      )}
    </button>
  );
}
