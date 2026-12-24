import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { createListening, initialListening, type Listening } from './listening';

import { saveStems, loadStems } from './stemStorage';
import type { Mix } from './listening';
import { stems } from './stemWave';
export interface StemStorage {
  directory: FileSystemDirectoryHandle;
  mix?: Mix;
  onMix: (mix: Mix) => void;
  onSaving?: (saving: boolean) => void;
}
export function useStemMixer(
  audio: Blob | null,
  player: RefObject<HTMLAudioElement | null>,
  setPlayError: (message: string) => void,
  storage?: StemStorage,
) {
  const mixer = useRef<ReturnType<typeof createListening> | null>(null);
  const [listening, setListening] = useState(initialListening);
  const [separation, setSeparation] = useState<{
    phase: 'stored' | 'idle' | 'processing' | 'syncing' | 'ready' | 'error';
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
    async function attach(wav: Blob) {
      if (!engine || mixer.current !== engine) return;
      await engine.attach(wav, () => {
        if (mixer.current !== engine) return;
        setListening(initialListening);
        engine.apply(initialListening);
        setSeparation({ phase: 'error', message: '分轨播放失败，已切回原曲。' });
      });
      if (mixer.current !== engine) return;
      const next: Listening = { mode: 'mix', mix: storage?.mix ?? initialListening.mix };
      engine.apply(next);
      setListening(next);
      setSeparation({ phase: 'ready', message: '' });
    }
    if (storage) {
      setSeparation({ phase: 'syncing', message: '正在读取本地分轨…' });
      try {
        const wav = await loadStems(storage.directory);
        if (mixer.current !== engine) return;
        if (wav) {
          await attach(wav);
          return;
        }
      } catch {
        if (mixer.current === engine)
          setSeparation({
            phase: 'error',
            message: '无法读取本地分轨，请检查歌曲目录中的 stems 文件夹。',
          });
        return;
      }
    }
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
        await attach(data.wav);
        if (job.current !== worker) return;
        job.current = null;
        if (storage) {
          storage.onSaving?.(true);
          setSeparation({ phase: 'ready', message: '正在保存分轨…' });
          let message = '';
          try {
            await saveStems(storage.directory, data.wav);
          } catch (e) {
            message =
              e instanceof Error && e.message.startsWith('浏览器')
                ? e.message
                : '分轨保存失败，本次仍可播放。';
          } finally {
            storage.onSaving?.(false);
          }
          if (mixer.current === engine)
            setSeparation((prev) => (prev.phase === 'ready' ? { phase: 'ready', message } : prev));
        }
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
    const media = player.current;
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
    if (next.mix !== listening.mix) storage?.onMix(next.mix);
    setListening(next);
  }

  useEffect(() => {
    setListening(initialListening);
    setSeparation({ phase: 'idle', message: '' });
    let active = true;
    if (storage?.directory.getDirectoryHandle) {
      void storage.directory
        .getDirectoryHandle('stems')
        .then(async (folder) => {
          await Promise.all(stems.map((key) => folder.getFileHandle(key + '.opus')));
          if (active)
            setSeparation((prev) =>
              prev.phase === 'idle' ? { phase: 'stored', message: '本地分轨已就绪' } : prev,
            );
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      job.current?.terminate();
      job.current = null;
      void mixer.current?.close();
      mixer.current = null;
    };
  }, [audio]);

  return { wake, controls: { listening, adjust, separation, separate, cancelSeparation } };
}

export type MixerControls = ReturnType<typeof useStemMixer>['controls'];
