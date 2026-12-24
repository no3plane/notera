import type { MixerControls } from './useStemMixer';
import { defaultMix, level, type Listening, type Mix } from './listening';
import { stems, type Stem } from './stemWave';

const names = { bass: '贝斯', other: '伴奏', drums: '鼓组', vocals: '人声' };

export function StemMixer({
  listening,
  adjust,
  separation,
  separate,
  cancelSeparation,
}: MixerControls) {
  return (
    <section className="transcription-listen" aria-label="扒歌细听">
      <div>
        <button
          type="button"
          aria-pressed={listening.mode === 'original'}
          onClick={() => {
            if (listening.mode !== 'original') adjust({ ...listening, mode: 'original' });
          }}
        >
          原曲
        </button>
        <button
          type="button"
          aria-pressed={listening.mode === 'mix'}
          disabled={separation.phase === 'processing' || separation.phase === 'syncing'}
          onClick={() =>
            separation.phase === 'ready' ? adjust({ ...listening, mode: 'mix' }) : separate()
          }
        >
          四轨混音
        </button>
        {separation.phase === 'processing' && (
          <button type="button" className="listen-separate" onClick={cancelSeparation}>
            取消分离
          </button>
        )}
      </div>
      {listening.mode === 'mix' && <Strips listening={listening} adjust={adjust} />}
      {separation.phase !== 'ready' && (
        <p aria-live="polite">
          {separation.message || '首次点「四轨混音」需下载约 181 MB 模型，歌曲在本机分离。'}
        </p>
      )}
    </section>
  );
}

function Strips({
  listening,
  adjust,
}: {
  listening: Listening;
  adjust: (next: Listening) => void;
}) {
  const { mix } = listening;
  function change(id: Stem, patch: Partial<Mix[Stem]>) {
    adjust({ ...listening, mix: { ...mix, [id]: { ...mix[id], ...patch } } });
  }
  return (
    <section className="stem-mixer" aria-label="四轨混音台">
      {stems.map((id) => {
        const name = names[id];
        const strip = mix[id];
        return (
          <div key={id} className="stem-strip" data-silent={!level(mix, id) || undefined}>
            <strong>{name}</strong>
            <input
              type="range"
              aria-label={name + '音量'}
              min="0"
              max="100"
              value={strip.volume}
              aria-valuetext={strip.volume + '%'}
              onChange={(event) => change(id, { volume: event.target.valueAsNumber })}
            />
            <span>{strip.volume}%</span>
            <button
              type="button"
              aria-label={name + '独听'}
              aria-pressed={strip.solo}
              onClick={() => change(id, { solo: !strip.solo })}
            >
              独听
            </button>
            <button
              type="button"
              className="stem-mute"
              aria-label={name + '静音'}
              aria-pressed={strip.muted}
              onClick={() => change(id, { muted: !strip.muted })}
            >
              静音
            </button>
          </div>
        );
      })}
      <div className="stem-footer">
        <small>{stems.some((key) => level(mix, key)) ? '正在使用混音' : '当前混音无声'}</small>
        <button type="button" onClick={() => adjust({ ...listening, mix: defaultMix })}>
          重置四轨
        </button>
      </div>
    </section>
  );
}
