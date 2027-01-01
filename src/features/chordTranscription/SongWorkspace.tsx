import { LyricsPanel } from './LyricsPanel';
import { KeyControl } from './KeyControl';
import { ModelHint } from './ModelHint';
import { StemMixer } from './StemMixer';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { analyzeBeats, analyzeEnhancedBeats, beatPeakTimes } from './beatAnalysis';
import type { EnhancedBeatScores } from './beatAnalysis';
import { ScoreGrid, sectionStartsFor } from './ScoreGrid';
import {
  beatIndexAt,
  detectedBeats,
  formatTime,
  measuresFor,
  METERS,
  snapDownbeats,
} from './score';
import type { Beat, Meter, Score } from './score';
import { ANALYSIS_LABELS, EMPTY_BEAT_GRID } from './projects';
import type { AnalysisMode, Project, Song, SongSection } from './projects';
import { usePlayback } from './usePlayback';

interface SongWorkspaceProps {
  song: Song;
  headingRef?: React.Ref<HTMLHeadingElement>;
  onBack?: () => void;
  backDisabled?: boolean;
  saveStatus?: React.ReactNode;
  onSaving?: (saving: boolean) => void;
  onUpdate: (id: string, changes: Partial<Project>) => void;
}

const NO_SECTIONS: SongSection[] = [];

type AnalysisDraft =
  | { mode: 'basic'; grid: Score; halfTempo: boolean }
  | { mode: 'enhanced'; scores: EnhancedBeatScores };

async function detectBasicGrid(
  audio: AudioBuffer,
  duration: number,
  signal: AbortSignal,
): Promise<Score> {
  const times = await analyzeBeats(audio, signal);
  const beats = detectedBeats(times, duration);
  if (beats.length < 2) return EMPTY_BEAT_GRID;
  return { ...EMPTY_BEAT_GRID, beats };
}

export function SongWorkspace({
  song: { audio, project, directory },
  onUpdate,
  onSaving,
  headingRef,
  onBack,
  backDisabled,
  saveStatus,
}: SongWorkspaceProps) {
  const {
    decoded,
    duration: mediaDuration,
    time,
    playing,
    loadError,
    playError,
    seek,
    toggle,
    playFrom,
    controls,
  } = usePlayback(audio, {
    directory,
    onSaving,
    mix: project.mix,
    onMix: (mix) => onUpdate(project.id, { mix }),
  });
  const [melody, setMelody] = useState(false);
  const duration = mediaDuration || project.duration;
  const { id, analysis, sections = NO_SECTIONS } = project;
  const grid = analysis ?? EMPTY_BEAT_GRID;
  const { beats, meter } = grid;
  const analysisDone = analysis !== null;
  const settingsId = useId();
  const [adjusting, setAdjusting] = useState(false);
  const replacementHintId = useId();
  const phase = controls.separation.phase;
  const [mixerOpen, setMixerOpen] = useState(phase === 'ready');
  const mixerId = useId();
  const mixing = controls.listening.mode === 'mix';
  const busy = phase === 'processing' || phase === 'syncing';
  const panelName = phase === 'ready' ? '调音台' : '分轨面板';
  const mixerLabel = phase === 'ready' ? (mixing ? '混音' : '原曲') : busy ? '分轨中' : '分轨';
  const mixerIcon = (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      {busy ? (
        <path className="mixer-spinner" d="M21 12a9 9 0 1 1-9-9" />
      ) : phase !== 'ready' ? (
        <path d="M3 5h11m4 0h3M3 12h4m4 0h10M3 19h14m4 0h.1" />
      ) : mixing ? (
        <>
          <path d="M5 3v9m0 5v4M12 3v4m0 5v9M19 3v11m0 5v2" />
          <circle cx="5" cy="14.5" r="2.5" />
          <circle cx="12" cy="9.5" r="2.5" />
          <circle cx="19" cy="16.5" r="2.5" />
        </>
      ) : (
        <path d="M2 10v4m4-7v10m4-14v18m4-13v8m4-11v14m4-9v4" />
      )}
    </svg>
  );
  const [calibrating, setCalibrating] = useState(false);
  const [analysisDraft, setAnalysisDraft] = useState<AnalysisDraft | null>(null);
  const hasResult = analysisDraft !== null;
  const enhancedDescriptionId = useId();
  const calibrationId = useId();
  const [melodyTools, setMelodyTools] = useState<HTMLDivElement | null>(null);
  const beatPanel = useRef<HTMLElement>(null);
  const beatButton = useRef<HTMLButtonElement>(null);

  function focusBeatTrigger() {
    beatButton.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!calibrating || melody) return;
    beatPanel.current?.focus({ preventScroll: true });
    if (hasResult) return;
    function dismiss(event: Event) {
      if (
        !(event.target instanceof Node) ||
        beatPanel.current?.contains(event.target) ||
        beatButton.current?.contains(event.target)
      )
        return;
      setCalibrating(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setCalibrating(false);
      focusBeatTrigger();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [calibrating, hasResult, melody]);
  const [notice, setNotice] = useState('');
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [beatThreshold, setBeatThreshold] = useState(50);
  const [downbeatThreshold, setDownbeatThreshold] = useState(50);
  const analysisRequest = useRef<AbortController | null>(null);
  const analyzing = analysisRequest.current !== null;
  useEffect(() => {
    if (hasResult) beatPanel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [hasResult]);
  const initialized = useRef(false);
  const available = decoded !== null && mediaDuration > 0 && !loadError;
  const loading = !available && !loadError;
  const playLabel = loading ? '正在读取歌曲…' : playing ? '暂停' : '播放';
  const detecting = available && !analysisDone;
  const hasChords = beats.some((beat) => beat.chord.trim());
  const analysisPreview = useMemo<Score | null>(() => {
    if (!available || !analysisDraft) return null;
    if (analysisDraft.mode === 'basic') {
      const { grid, halfTempo } = analysisDraft;
      if (!halfTempo) return grid;
      return { ...grid, beats: grid.beats.filter((_, index) => index % 2 === 0) };
    }
    const { beat, downbeat } = analysisDraft.scores;
    const found = detectedBeats(beatPeakTimes(beat, beatThreshold), duration);
    if (found.length < 2) return null;
    const boundaries = snapDownbeats(found, beatPeakTimes(downbeat, downbeatThreshold));
    return {
      meter,
      beats: found,
      downbeatIds: boundaries.length ? boundaries : undefined,
      fixedMeasureGrouping: false,
    };
  }, [analysisDraft, available, beatThreshold, downbeatThreshold, duration, meter]);
  const {
    beats: displayBeats,
    meter: displayMeter,
    downbeatIds: displayDownbeatIds,
    fixedMeasureGrouping,
  } = analysisPreview ?? grid;
  const usesDetectedMeasures = displayDownbeatIds !== undefined && !fixedMeasureGrouping;
  useEffect(() => () => analysisRequest.current?.abort(), [decoded, id]);
  const measures = useMemo(
    () =>
      measuresFor({
        beats: displayBeats,
        meter: displayMeter,
        downbeatIds: usesDetectedMeasures ? displayDownbeatIds : undefined,
      }),
    [displayBeats, displayMeter, displayDownbeatIds, usesDetectedMeasures],
  );
  const scoreRef = useRef<HTMLElement>(null);
  const markers = useMemo(
    () =>
      [...sectionStartsFor(measures, sections)].map(([start, section], index) => ({
        start,
        time: measures[start].start,
        name: section.name || `第 ${index + 1} 段`,
      })),
    [measures, sections],
  );
  function jumpToSection(start: number) {
    const viewport = scoreRef.current?.querySelector('.transcription-grid-scroll');
    const section = viewport?.querySelector(`[data-section-start="${start}"]`);
    if (viewport && section) {
      viewport.scrollTop +=
        section.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    }
    seek(measures[start].start);
  }
  const activeBeat = available ? (displayBeats[beatIndexAt(displayBeats, time)]?.id ?? null) : null;
  const update = useCallback((changes: Partial<Project>) => onUpdate(id, changes), [id, onUpdate]);

  function toggleSection(time: number) {
    const next = sections.some((section) => section.time === time)
      ? sections.filter((section) => section.time !== time)
      : [...sections, { time, name: '' }].sort((a, b) => a.time - b.time);
    update({ sections: next });
  }

  function renameSection(time: number, name: string) {
    const current = sections.find((section) => section.time === time);
    if ((current?.name ?? '') === name) return;
    const next = current
      ? sections.map((section) => (section === current ? { time, name } : section))
      : [{ time, name }, ...sections];
    update({ sections: next.filter((section) => section.time > 0 || section.name) });
  }

  const updateGrid = useCallback(
    (changes: Partial<Score>) => {
      if (analysis) update({ analysis: { ...analysis, ...changes } });
    },
    [update, analysis],
  );

  useEffect(() => {
    if (!available || initialized.current) return;
    initialized.current = true;
    if (project.duration <= 0) update({ duration });
  }, [available, duration, project.duration, update]);

  useEffect(() => {
    if (!decoded || !detecting) return;
    const controller = new AbortController();
    void detectBasicGrid(decoded, duration, controller.signal)
      .then((grid) => {
        if (controller.signal.aborted) return;
        update({ analysis: { ...grid, mode: 'basic' } });
      })
      .catch(() => {
        if (!controller.signal.aborted) update({ analysis: { ...EMPTY_BEAT_GRID, mode: 'basic' } });
      });
    return () => controller.abort();
  }, [decoded, detecting, duration, update]);

  useEffect(() => {
    if (!available) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.code !== 'Space' && event.key !== ' ') ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const insideChord = Boolean(event.target.closest('.transcription-beat input'));
      if (
        !insideChord &&
        (event.shiftKey ||
          event.target.closest('button, a, select, input, textarea, summary, [contenteditable]'))
      )
        return;
      event.preventDefault();
      if (!event.repeat) toggle();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [available, toggle]);

  const selectBeat = useCallback(
    (beat: Beat) => {
      setNotice('');
      seek(beat.time);
    },
    [seek],
  );

  const setChord = useCallback(
    (id: number, chord: string) => {
      if (analysisDraft || analysisRequest.current) return;
      updateGrid({ beats: beats.map((beat) => (beat.id === id ? { ...beat, chord } : beat)) });
    },
    [beats, analysisDraft, updateGrid],
  );

  async function startAnalysis(mode: AnalysisMode) {
    if (!available || !decoded || detecting || analysisRequest.current || analysisDraft) return;
    const controller = new AbortController();
    analysisRequest.current = controller;
    const label = ANALYSIS_LABELS[mode];
    setAnalysisStatus(mode === 'enhanced' ? '正在加载分析模型…' : '正在快速识别拍点…');
    try {
      if (mode === 'basic') {
        const grid = await detectBasicGrid(decoded, duration, controller.signal);
        if (controller.signal.aborted) return;
        if (!grid.beats.length) {
          setAnalysisStatus(`${label}未找到可用拍点。`);
          return;
        }
        setAnalysisDraft({ mode, halfTempo: false, grid: { ...grid, meter } });
      } else {
        const scores = await analyzeEnhancedBeats(decoded, controller.signal, (message) => {
          if (!controller.signal.aborted) setAnalysisStatus(message);
        });
        if (controller.signal.aborted) return;
        setBeatThreshold(50);
        setDownbeatThreshold(50);
        setAnalysisDraft({ mode, scores });
      }
      setAnalysisStatus('');
    } catch {
      if (!controller.signal.aborted) {
        setAnalysisStatus(
          `${label}失败。${mode === 'enhanced' ? '可以联网后重试。' : '可以重试。'}`,
        );
      }
    } finally {
      if (analysisRequest.current === controller) {
        analysisRequest.current = null;
        if (!controller.signal.aborted) setCalibrating(true);
      }
    }
  }

  function cancelAnalysis() {
    analysisRequest.current?.abort();
    analysisRequest.current = null;
    setAdjusting(false);
    setAnalysisDraft(null);
    setAnalysisStatus('');
  }

  function applyAnalysis() {
    if (!analysisDraft || !analysisPreview) return;
    const { mode } = analysisDraft;
    update({ analysis: { ...analysisPreview, mode } });
    cancelAnalysis();
    setCalibrating(false);
    focusBeatTrigger();
    setNotice(`已应用${ANALYSIS_LABELS[mode]}。`);
  }

  function toggleCalibration() {
    if (hasResult) return;
    setCalibrating(!calibrating);
    setNotice('');
  }

  const currentDownbeatIds = usesDetectedMeasures
    ? (displayDownbeatIds ?? []).filter((id) => id !== beats[0]?.id)
    : measures.slice(1).map((measure) => measure.beats[0].id);
  function toggleDownbeat(beat: Beat) {
    if (beat.id === beats[0]?.id) return;
    const next = new Set(currentDownbeatIds);
    const wasDownbeat = next.delete(beat.id);
    if (!wasDownbeat) next.add(beat.id);
    const ordered = beats.filter((beat) => next.has(beat.id)).map((beat) => beat.id);
    updateGrid({
      downbeatIds: ordered,
      fixedMeasureGrouping: false,
    });
    setNotice(wasDownbeat ? '已取消该拍的重拍标记。' : '已将该拍设为重拍。');
  }

  function deleteBeat(target: Beat) {
    if (
      target.chord.trim() &&
      !window.confirm(`删除这一拍也会删掉和弦「${target.chord}」。要继续吗？`)
    )
      return;

    const remainingBeats = beats.filter((beat) => beat.id !== target.id);
    const remainingDownbeats = currentDownbeatIds.filter((id) => id !== target.id);
    updateGrid({
      beats: remainingBeats,
      downbeatIds: remainingDownbeats,
      fixedMeasureGrouping: false,
    });
    setNotice('已删除该拍。');
  }

  const songTitle = (
    <div className="transcription-song">
      <h2 ref={headingRef} tabIndex={-1} title={id}>
        {id}
      </h2>
    </div>
  );
  return (
    <>
      <div className="song-player">
        <div className="transcription-transport" aria-label="播放控制">
          {onBack && (
            <button
              className="song-back"
              type="button"
              aria-label="返回歌曲列表"
              title="返回歌曲列表"
              disabled={backDisabled}
              onClick={onBack}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15.5 5 8.5 12l7 7" />
              </svg>
              返回
            </button>
          )}
          <div className="playback-group" role="group" aria-label="歌曲播放">
            <button
              className="transcription-play"
              type="button"
              aria-label={playLabel}
              aria-busy={loading}
              title={playLabel}
              disabled={!available}
              onClick={toggle}
            >
              <span
                aria-hidden="true"
                className={loading ? 'loading-glyph' : playing ? 'pause-glyph' : 'play-glyph'}
              />
            </button>
            <div className="transcription-clock" aria-label="播放时间">
              <strong>{formatTime(time)}</strong>
              <ProgressBar
                time={time}
                duration={duration}
                disabled={!available}
                seek={seek}
                markers={markers}
                jump={jumpToSection}
              />
              <span>{formatTime(duration)}</span>
            </div>
          </div>
          <div className="player-tools" role="group" aria-label="音频工具">
            <KeyControl
              key={id}
              audio={available ? decoded : null}
              value={project.songKey}
              onChange={(songKey) => update({ songKey })}
            />
            <button
              type="button"
              className="mixer-toggle"
              data-active={mixing}
              disabled={!available}
              aria-expanded={mixerOpen}
              aria-controls={mixerOpen ? mixerId : undefined}
              title={(mixerOpen ? '收起' : '展开') + panelName}
              onClick={() => setMixerOpen((open) => !open)}
            >
              {mixerIcon}
              {mixerLabel}
            </button>
          </div>
        </div>
        {saveStatus}
        {available && mixerOpen && (
          <div id={mixerId}>
            <StemMixer {...controls} />
          </div>
        )}
      </div>
      <div
        className="beat-anchor"
        aria-label="歌曲工具"
        data-pending={!calibrating && !!analysisDraft}
        data-analyzing={!calibrating && analyzing}
      >
        <div className="song-tools">
          <div className="score-switch" role="group" aria-label="谱面类型">
            {['和弦谱', '旋律谱'].map((label, i) => (
              <button
                key={label}
                type="button"
                aria-pressed={melody === (i === 1)}
                onClick={() => {
                  setMelody(i === 1);
                  if (i === 1) setCalibrating(false);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {melody ? (
            <div className="melody-tools" ref={setMelodyTools} />
          ) : (
            <button
              type="button"
              ref={beatButton}
              className="transcription-calibration-toggle"
              aria-description={analysisDraft ? '分析结果待确认' : analyzing ? '分析中' : undefined}
              disabled={!calibrating && (!available || detecting)}
              aria-expanded={calibrating}
              aria-controls={calibrating && available ? calibrationId : undefined}
              onClick={toggleCalibration}
            >
              节拍
            </button>
          )}
        </div>
        {!melody && available && calibrating && (
          <section
            ref={beatPanel}
            tabIndex={-1}
            className="transcription-calibration"
            id={calibrationId}
            aria-label="节拍"
          >
            {analysisDraft ? (
              <div className="analysis-result">
                <strong role="status">
                  {analysisPreview
                    ? `${ANALYSIS_LABELS[analysisDraft.mode]}完成`
                    : '当前门槛下不足两拍'}
                </strong>
                <p>
                  {analysisPreview
                    ? '播放歌曲，检查高亮的拍点。使用此结果或取消后即可编辑谱面。'
                    : '请在「调整节拍」中调低拍点筛选门槛。'}
                </p>
                {hasChords && (
                  <p className="replacement-warning" id={replacementHintId}>
                    使用新拍点会清除已填和弦。
                  </p>
                )}
                <div className="transcription-calibration-row">
                  <button
                    type="button"
                    className="transcription-primary"
                    disabled={!analysisPreview}
                    aria-describedby={hasChords ? replacementHintId : undefined}
                    onClick={applyAnalysis}
                  >
                    使用此结果
                  </button>
                  <button
                    type="button"
                    className="adjust-beats"
                    aria-expanded={adjusting}
                    aria-controls={settingsId}
                    onClick={() => setAdjusting(!adjusting)}
                  >
                    调整节拍
                  </button>
                  <button type="button" className="cancel-result" onClick={cancelAnalysis}>
                    取消
                  </button>
                </div>
                <div id={settingsId} hidden={!adjusting}>
                  {analysisDraft.mode === 'basic' ? (
                    <div className="basic-preview-settings">
                      <span>每小节几拍？</span>
                      <select
                        aria-label="拍号"
                        value={displayMeter}
                        onChange={(event) =>
                          setAnalysisDraft({
                            ...analysisDraft,
                            grid: { ...analysisDraft.grid, meter: event.target.value as Meter },
                          })
                        }
                      >
                        {(Object.keys(METERS) as Meter[]).map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                      <span>拍点太密？</span>
                      <div className="beat-rate" role="group" aria-label="节拍">
                        {[false, true].map((halfTempo) => (
                          <button
                            key={String(halfTempo)}
                            type="button"
                            aria-pressed={analysisDraft.halfTempo === halfTempo}
                            onClick={() => setAnalysisDraft({ ...analysisDraft, halfTempo })}
                          >
                            {halfTempo ? '减半' : '原始'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="beat-thresholds">
                      {[
                        {
                          label: '拍点筛选门槛',
                          value: beatThreshold,
                          setValue: setBeatThreshold,
                        },
                        {
                          label: '重拍（小节首拍）门槛',
                          value: downbeatThreshold,
                          setValue: setDownbeatThreshold,
                        },
                      ].map(({ label, value, setValue }) => (
                        <label key={label}>
                          {label} {value} / 100
                          <input
                            type="range"
                            min={20}
                            max={90}
                            step={5}
                            value={value}
                            onChange={(event) => {
                              setValue(Number(event.target.value));
                            }}
                          />
                        </label>
                      ))}
                      <button
                        type="button"
                        disabled={beatThreshold === 50 && downbeatThreshold === 50}
                        onClick={() => {
                          setBeatThreshold(50);
                          setDownbeatThreshold(50);
                        }}
                      >
                        恢复默认门槛
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : analyzing ? (
              <div className="transcription-calibration-row">
                <p role="status">{analysisStatus}</p>
                <button type="button" onClick={cancelAnalysis}>
                  取消分析
                </button>
              </div>
            ) : (
              <>
                <div className="beat-settings">
                  <div role="group" aria-label="节拍分析">
                    <strong>
                      {beats.length ? '重新分析' : '识别拍点'}
                      {analysis && <span>当前：{ANALYSIS_LABELS[analysis.mode]}</span>}
                    </strong>
                    <button
                      className="beat-option"
                      type="button"
                      aria-label={ANALYSIS_LABELS.basic}
                      onClick={() => void startAnalysis('basic')}
                    >
                      {ANALYSIS_LABELS.basic}
                      <small>识别拍点，手动指定拍号</small>
                    </button>
                    <button
                      className="beat-option"
                      type="button"
                      aria-label={ANALYSIS_LABELS.enhanced}
                      aria-describedby={enhancedDescriptionId}
                      onClick={() => void startAnalysis('enhanced')}
                    >
                      {ANALYSIS_LABELS.enhanced}
                      <small id={enhancedDescriptionId}>
                        自动识别拍点和小节
                        <ModelHint kind="beat" />
                      </small>
                    </button>
                  </div>
                </div>
                {analysisStatus && <p role="status">{analysisStatus}</p>}
              </>
            )}
          </section>
        )}
      </div>
      {(loadError || playError) && (
        <p className="transcription-feedback" role="alert">
          {loadError || playError}
        </p>
      )}
      {melody && (
        <LyricsPanel
          key={id}
          practice={{
            tools: melodyTools,
            songTitle,
            playFrom,
            playing,
            seek,
            toggle,
            songKey: project.songKey,
          }}
          name={id}
          saved={project.lyrics}
          save={(lyrics) => update({ lyrics })}
          time={time}
          duration={duration}
          seek={seek}
        />
      )}
      {!melody && (
        <section ref={scoreRef} className="transcription-score" aria-label="和弦谱">
          {!analysisDraft && !analyzing && notice && (
            <p className="transcription-feedback" role="status">
              {notice}
            </p>
          )}
          {measures.length > 0 ? (
            <ScoreGrid
              songTitle={songTitle}
              measures={measures}
              sections={sections}
              beatsPerMeasure={usesDetectedMeasures ? undefined : METERS[displayMeter]}
              activeBeat={activeBeat}
              playing={playing}
              previewing={Boolean(analysisDraft || analyzing)}
              onSelectBeat={selectBeat}
              onToggleDownbeat={toggleDownbeat}
              onDeleteBeat={deleteBeat}
              onSeek={seek}
              onChord={setChord}
              onToggleSection={toggleSection}
              onRenameSection={renameSection}
            />
          ) : (
            <div className="transcription-score-empty">
              {songTitle}
              <p role={detecting ? 'status' : undefined}>
                {detecting
                  ? '正在快速识别拍点…'
                  : available
                    ? '当前谱面没有拍点。可以打开「节拍」选择分析方式。'
                    : '和弦格将在音频载入并检测节拍后出现。'}
              </p>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function ProgressBar({
  markers,
  jump,
  time,
  duration,
  disabled,
  seek,
}: {
  time: number;
  duration: number;
  disabled: boolean;
  seek: (seconds: number) => void;
  markers: { start: number; time: number; name: string }[];
  jump: (start: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [hoveredStart, setHoveredStart] = useState<number | null>(null);
  const points = markers.slice(1);
  const hovered = points.find((point) => point.start === hoveredStart);
  const percent = duration ? (100 * time) / duration : 0;
  return (
    <div className="song-progress">
      <input
        type="range"
        aria-label="播放进度"
        aria-valuetext={formatTime(time)}
        disabled={disabled}
        min={0}
        max={duration}
        step="0.1"
        value={time}
        style={{
          backgroundImage:
            'linear-gradient(to right, #397454 ' + percent + '%, #dfe6df ' + percent + '%)',
        }}
        onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        onPointerMove={(e) => {
          if (disabled || e.pointerType === 'touch') return;
          const rect = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(1, (e.clientX - rect.left - 6) / (rect.width - 12))));
        }}
        onPointerLeave={() => setHover(null)}
      />
      {duration > 0 && markers.length > 1 && (
        <nav
          className="progress-markers"
          aria-label="段落导航"
          style={{ '--playhead': percent + '%' } as React.CSSProperties}
        >
          {points.map((marker, index) => (
            <button
              type="button"
              key={marker.start}
              disabled={disabled}
              aria-label={marker.name}
              data-played={marker.time <= time}
              onPointerEnter={() => setHoveredStart(marker.start)}
              onPointerLeave={() => setHoveredStart(null)}
              onFocus={() => setHoveredStart(marker.start)}
              onBlur={() => setHoveredStart(null)}
              aria-current={
                marker.time <= time &&
                (index === points.length - 1 || time < points[index + 1].time)
                  ? 'location'
                  : undefined
              }
              style={{ left: Math.min(100, (marker.time / duration) * 100) + '%' }}
              onClick={() => jump(marker.start)}
            />
          ))}
        </nav>
      )}
      {hovered && duration > 0 && hover === null && (
        <span
          role="tooltip"
          style={{ left: `calc(6px + (100% - 12px) * ${Math.min(1, hovered.time / duration)})` }}
        >
          {hovered.name}
        </span>
      )}
      {hover !== null && (
        <span aria-hidden="true" style={{ left: hover * 100 + '%' }}>
          {formatTime(hover * duration)}
        </span>
      )}
    </div>
  );
}
