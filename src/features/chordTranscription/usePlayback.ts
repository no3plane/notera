import { useCallback, useEffect, useRef, useState } from 'react';
import { useStemMixer } from './useStemMixer';

export function usePlayback(audio: Blob | null, position: number) {
  const start = useRef(position);
  const media = useRef<HTMLAudioElement | null>(null);
  const [decoded, setDecoded] = useState<AudioBuffer | null>(null);
  const [time, setTime] = useState(position);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [playError, setPlayError] = useState('');
  const [commitPosition, setCommitPosition] = useState(position);
  const { wake, controls } = useStemMixer(audio, media, setPlayError);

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
    start.current = position;
  }, [position]);

  useEffect(() => {
    setDecoded(null);
    setDuration(0);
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
      player.currentTime = Math.min(start.current, player.duration);
      setTime(player.currentTime);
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
      setCommitPosition(player.ended ? 0 : player.currentTime);
    };
    player.onended = () => setCommitPosition(0);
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
      player.onloadedmetadata =
        player.onerror =
        player.onplay =
        player.onpause =
        player.onended =
          null;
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
    setCommitPosition(next);
  }, []);

  const toggle = useCallback(() => {
    const player = media.current;
    if (!player?.duration) return;
    if (!player.paused) player.pause();
    else startPlaying(player);
  }, [startPlaying]);

  return {
    controls,
    decoded,
    duration,
    time,
    playing,
    loadError,
    playError,
    commitPosition,
    seek,
    toggle,
  };
}
