import { useCallback, useEffect, useRef, useState } from 'react';
import { useStemMixer, type StemStorage } from './useStemMixer';

export function usePlayback(audio: Blob | null, storage?: StemStorage) {
  const media = useRef<HTMLAudioElement | null>(null);
  const [decoded, setDecoded] = useState<AudioBuffer | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [playError, setPlayError] = useState('');
  const { wake, controls } = useStemMixer(audio, media, setPlayError, storage);

  const startPlaying = useCallback(
    (player: HTMLAudioElement) => {
      wake();
      setPlayError('');
      void player.play().catch((error) => {
        if (media.current === player && error.name !== 'AbortError')
          setPlayError('无法播放音频，请再点击一次播放。');
      });
    },
    [wake],
  );

  useEffect(() => {
    setDecoded(null);
    setDuration(0);
    setTime(0);
    setPlaying(false);
    setLoadError('');
    setPlayError('');
    if (!audio) return;
    const player = new Audio();
    media.current = player;
    const url = URL.createObjectURL(audio);
    let frame = 0;
    function tick() {
      const current = player.currentTime;
      setTime((previous) => (Math.abs(previous - current) < 0.028 ? previous : current));
      frame = requestAnimationFrame(tick);
    }
    function fail() {
      if (media.current === player) setLoadError('无法读取音频，请换一个浏览器支持的音频文件。');
    }
    player.onerror = fail;
    player.onloadedmetadata = () => {
      if (!Number.isFinite(player.duration) || player.duration <= 0) return fail();
      setDuration(player.duration);
    };
    player.onplay = () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      tick();
    };
    player.onpause = () => {
      cancelAnimationFrame(frame);
      setPlaying(false);
      setTime(player.currentTime);
    };
    player.src = url;
    void audio
      .arrayBuffer()
      .then((data) => new OfflineAudioContext(2, 1, 22050).decodeAudioData(data))
      .then((buffer) => {
        if (media.current === player) setDecoded(buffer);
      })
      .catch(fail);
    return () => {
      media.current = null;
      cancelAnimationFrame(frame);
      player.onloadedmetadata = player.onerror = player.onplay = player.onpause = null;
      player.pause();
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(url);
    };
  }, [audio]);

  const seek = useCallback((seconds: number) => {
    const player = media.current;
    if (!player?.duration) return;
    const next = Math.max(0, Math.min(seconds, player.duration));

    player.currentTime = next;
    setTime(next);
  }, []);

  const playFrom = useCallback(
    (seconds: number) => {
      const player = media.current;
      if (!player?.duration) return;
      seek(seconds);
      if (player.paused) startPlaying(player);
    },
    [seek, startPlaying],
  );

  const toggle = useCallback(() => {
    const player = media.current;
    if (!player?.duration) return;
    if (!player.paused) player.pause();
    else startPlaying(player);
  }, [startPlaying]);

  return {
    playFrom,
    controls,
    decoded,
    duration,
    time,
    playing,
    loadError,
    playError,
    seek,
    toggle,
  };
}
