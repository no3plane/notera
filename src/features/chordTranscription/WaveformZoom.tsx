import { useState } from 'react';

const ZOOM_LEVELS = [1, 2, 4, 8, 16];

export function WaveformZoom({ onZoom }: { onZoom: (factor: number) => void }) {
  const [level, setLevel] = useState(0);

  function changeZoom(nextLevel: number) {
    const factor = ZOOM_LEVELS[nextLevel];
    if (factor === undefined || nextLevel === level) return;
    setLevel(nextLevel);
    onZoom(factor);
  }

  return (
    <div className="transcription-wave-zoom" role="group" aria-label="波形缩放">
      <button
        type="button"
        aria-label="缩小"
        title="缩小"
        aria-disabled={level === 0}
        onClick={() => changeZoom(level - 1)}
      >
        <span className="transcription-wave-zoom-mark" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="放大"
        title="放大"
        aria-disabled={level === ZOOM_LEVELS.length - 1}
        onClick={() => changeZoom(level + 1)}
      >
        <span className="transcription-wave-zoom-mark" data-plus aria-hidden="true" />
      </button>
      <button
        type="button"
        title="复位到 1×"
        aria-disabled={level === 0}
        onClick={() => changeZoom(0)}
      >
        复位
      </button>
    </div>
  );
}
