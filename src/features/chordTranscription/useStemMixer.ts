import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import { createListening, initialListening, type Listening } from './listening';

export function useStemMixer(
  audio: Blob | null,
  wave: RefObject<WaveSurfer | null>,
  setPlayError: (message: string) => void,
) {
  const mixer = useRef<ReturnType<typeof createListening> | null>(null);
  const [listening, setListening] = useState(initialListening);
  const [separation, setSeparation] = useState<{
    phase: 'idle' | 'processing' | 'syncing' | 'ready' | 'error';
    message: string;
  }>({ phase: 'idle', message: '' });
  const progress = (message: string) => setSeparation({ phase: 'processing', message });
  const job = useRef<Worker | null>(null);
  function cancelSeparation() {
    job.current?.terminate();
    job.current = null;
    setSeparation({ phase: 'idle', message: '' });
  }
  async function separate() {
    if (!audio || job.current) return;
    const engine = enable();
    if (!engine) return;
    let worker: Worker;
    try {
      worker = new Worker(new URL('./stems.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setSeparation({ phase: 'error', message: '无法启动分轨任务，仍可播放原曲。' });
      return;
    }
    job.current = worker;
    function fail() {
      if (job.current !== worker) return;
      cancelSeparation();
      setSeparation({
        phase: 'error',
        message: '分离失败，仍可播放原曲。请检查网络和可用内存后重试。',
      });
    }
    worker.onerror = fail;
    worker.onmessage = async ({ data }) => {
      if (job.current !== worker) return;
      if (data.error) return fail();
      if (data.progress) return progress(data.progress);
      setSeparation({ phase: 'syncing', message: '正在同步音轨…' });
      worker.terminate();
      try {
        await engine.attach(data.wav, () => {
          if (mixer.current !== engine) return;
          setListening(initialListening);
          engine.apply(initialListening);
          setSeparation({ phase: 'error', message: '分轨播放失败，已切回原曲。' });
        });
        if (job.current !== worker) return;
        job.current = null;
        const next: Listening = { ...initialListening, mode: 'mix' };
        engine.apply(next);
        setListening(next);
        setSeparation({ phase: 'ready', message: '' });
      } catch {
        fail();
      }
    };
    try {
      progress('正在读取歌曲…');
      const encoded = await audio.arrayBuffer();
      if (job.current !== worker) return;
      const buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(encoded);
      if (job.current !== worker) return;
      const left = buffer.getChannelData(0).slice();
      const right = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0).slice();
      progress('正在加载分轨模型…');
      worker.postMessage({ left, right }, [left.buffer, right.buffer]);
    } catch {
      fail();
    }
  }

  const wake = useCallback(() => {
    const current = mixer.current;
    void current?.resume().catch(() => {
      if (current === mixer.current) setPlayError('请点击播放，重新启用声音。');
    });
  }, [setPlayError]);

  function enable() {
    const media = wave.current?.getMediaElement();
    if (!media) return;
    try {
      mixer.current ??= createListening(media);
      setPlayError('');
      wake();
      return mixer.current;
    } catch {
      setPlayError('浏览器无法开启细听功能，请使用原曲播放。');
    }
  }

  function adjust(next: Listening) {
    const active = enable();
    if (!active) return;
    active.apply(next);
    setListening(next);
  }

  useEffect(() => {
    setListening(initialListening);
    setSeparation({ phase: 'idle', message: '' });
    return () => {
      job.current?.terminate();
      job.current = null;
      void mixer.current?.close();
      mixer.current = null;
    };
  }, [audio]);

  return { wake, controls: { listening, adjust, separation, separate, cancelSeparation } };
}

export type MixerControls = ReturnType<typeof useStemMixer>['controls'];
