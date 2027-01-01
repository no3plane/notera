import { ModelHint } from './ModelHint';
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
  const { phase, message } = separation;
  const busy = phase === 'processing' || phase === 'syncing';
  const percent = message.match(/(\d+)%/);
  const original = listening.mode === 'original';
  return (
    <section className="transcription-listen" aria-label="扒歌细听">
      {phase === 'ready' ? (
        <>
          <div className="mixer-row">
            <div className="score-switch" role="group" aria-label="试听模式">
              {(['original', 'mix'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={listening.mode === mode}
                  onClick={() => adjust({ ...listening, mode })}
                >
                  {mode === 'original' ? '原曲' : '混音'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="listen-reset"
              disabled={original}
              title="恢复所有音量，取消独听和静音"
              onClick={() => adjust({ ...listening, mix: defaultMix })}
            >
              重置
            </button>
          </div>
          {message && <p role="status">{message}</p>}
          <Strips listening={listening} adjust={adjust} />
        </>
      ) : busy ? (
        <>
          <div className="mixer-row">
            <p role="status">{message}</p>
            {phase === 'processing' && (
              <button type="button" onClick={cancelSeparation}>
                取消分离
              </button>
            )}
          </div>
          <progress
            aria-label="分轨进度"
            max={100}
            value={percent ? Number(percent[1]) : undefined}
          />
        </>
      ) : (
        <div className="mixer-row">
          <div>
            {phase === 'idle' ? (
              <>
                <strong>分离人声、伴奏、贝斯和鼓组</strong>
                <ModelHint kind="stem" />
              </>
            ) : (
              <p role="status">{message}</p>
            )}
          </div>
          <button className="transcription-primary" type="button" onClick={() => separate()}>
            {phase === 'error' ? '重试' : phase === 'stored' ? '加载分轨' : '开始分轨'}
          </button>
        </div>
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
    <fieldset disabled={listening.mode === 'original'} className="stem-mixer" aria-label="分轨音量">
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
    </fieldset>
  );
}
