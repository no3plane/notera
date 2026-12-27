import { useEffect, useRef, useState } from 'react';
import { runAudioAnalysis } from './audioAnalysis';

interface Props {
  audio: AudioBuffer | null;
  value?: string;
  onChange: (key: string) => void;
}

export function KeyControl({ audio, value, onChange }: Props) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setState('idle');
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [audio]);

  if (value)
    return (
      <span role="status" className="song-key">
        {value}
      </span>
    );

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

  return (
    <button
      type="button"
      disabled={!audio || state === 'busy'}
      aria-busy={state === 'busy'}
      title={state === 'failed' ? '点击重试' : '识别全曲调性'}
      onClick={detect}
    >
      {state === 'busy' ? '识别中…' : state === 'failed' ? '识别失败' : '调性'}
    </button>
  );
}
