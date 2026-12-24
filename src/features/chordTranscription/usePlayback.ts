import { useCallback, useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { useStemMixer } from './useStemMixer';

export function usePlayback(audio: Blob | null, position: number) {
  const container = useRef<HTMLDivElement>(null);
  const start = useRef(position);
  const wave = useRef<WaveSurfer | null>(null);
  const [decoded, setDecoded] = useState<AudioBuffer | null>(null);
  const [wrapper, setWrapper] = useState<HTMLElement | null>(null);
  const [time, setTime] = useState(position);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [playError, setPlayError] = useState('');
  const [commitPosition, setCommitPosition] = useState(position);
  const { wake, controls } = useStemMixer(audio, wave, setPlayError);

  const startPlaying = useCallback(
    (player: WaveSurfer) => {
      wake();
      setPlayError('');
      void player.play().catch(() => {
        if (wave.current === player) setPlayError('无法播放音频，请再点击一次播放。');
      });
    },
    [wake],
  );

  useEffect(() => {
    start.current = position;
  }, [position]);

  useEffect(() => {
    if (!audio || !container.current) return;
    setDecoded(null);
    setWrapper(null);
    setDuration(0);
    setPlaying(false);
    setLoadError('');
    setPlayError('');
    const compact = window.matchMedia('(max-width: 560px)');
    const waveformHeight = () => (compact.matches ? 68 : 96);
    const player = WaveSurfer.create({
      container: container.current,
      height: waveformHeight(),
      waveColor: '#98aaa0',
      progressColor: '#397454',
      cursorColor: '#244d38',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 1,
      sampleRate: 22050,
      dragToSeek: true,
      autoCenter: false,
    });
    const resizeWaveform = () => player.setOptions({ height: waveformHeight() });
    compact.addEventListener('change', resizeWaveform);
    wave.current = player;
    const unsubscribe = [
      player.on('timeupdate', (current) => {
        setTime((previous) => (Math.abs(previous - current) < 0.028 ? previous : current));
      }),
      player.on('interaction', (current) => {
        setTime(current);
        setCommitPosition(current);
      }),
      player.on('play', () => setPlaying(true)),
      player.on('pause', () => {
        setPlaying(false);
        setCommitPosition(player.getCurrentTime());
      }),
      player.on('finish', () => {
        setTime(player.getDuration());
        setCommitPosition(0);
      }),
      player.on('error', () => {
        setLoadError('无法读取音频，请换一个浏览器支持的音频文件。');
      }),
    ];
    void player
      .loadBlob(audio)
      .then(() => {
        if (wave.current !== player) return;
        const buffer = player.getDecodedData();
        if (!buffer || !player.getDuration()) {
          setLoadError('无法读取音频数据。');
          return;
        }
        setDuration(player.getDuration());
        const position = Math.min(start.current, player.getDuration());
        if (position > 0) player.setTime(position);
        setTime(position);
        setWrapper(player.getWrapper());
        setDecoded(buffer);
      })
      .catch(() => {
        if (wave.current === player) setLoadError('无法读取音频，请换一个浏览器支持的音频文件。');
      });
    return () => {
      wave.current = null;
      compact.removeEventListener('change', resizeWaveform);
      unsubscribe.forEach((off) => off());
      player.destroy();
    };
  }, [audio]);

  const seek = useCallback((seconds: number) => {
    const player = wave.current;
    if (!player?.getDuration()) return;
    const next = Math.max(0, Math.min(seconds, player.getDuration()));

    player.setTime(next);
    setTime(next);
    setCommitPosition(next);
  }, []);

  const toggle = useCallback(() => {
    const player = wave.current;
    if (!player?.getDuration()) return;
    if (player.isPlaying()) player.pause();
    else startPlaying(player);
  }, [startPlaying]);

  const setSpeed = useCallback((speed: number) => {
    wave.current?.setPlaybackRate(speed, true);
  }, []);

  function setZoom(factor: number) {
    const player = wave.current;
    if (!player?.getDuration() || !container.current) return;
    const width = container.current.clientWidth;
    player.zoom(factor === 1 ? 0 : (width / player.getDuration()) * factor);
    if (factor > 1)
      player.setScrollTime(
        Math.max(0, player.getCurrentTime() - player.getDuration() / factor / 2),
      );
  }

  return {
    controls,
    container,
    decoded,
    duration,
    wrapper,
    time,
    playing,
    loadError,
    playError,
    commitPosition,
    seek,
    toggle,
    setSpeed,
    setZoom,
  };
}
