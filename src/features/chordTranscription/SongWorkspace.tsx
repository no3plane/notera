import { KeyControl } from './KeyControl';
import { ModelHint } from './ModelHint';
import { StemMixer } from './StemMixer';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { analyzeBeats, analyzeEnhancedBeats, beatPeakTimes } from './beatAnalysis';
import type { EnhancedBeatScores } from './beatAnalysis';
import { HalfTempoPreview } from './HalfTempoPreview';
import { previewHalfTempo, restoreHalfTempoBeats } from './halfTempo';
import type { BeatPhase, ChordDecision } from './halfTempo';
import { ScoreGrid } from './ScoreGrid';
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

interface HalfTempoEdit {
  phase: BeatPhase;
  decisions: Map<number, ChordDecision>;
}

interface HalfTempoUndo {
  beats: Beat[];
  downbeatIds: Score['downbeatIds'];
  movedChords: ReadonlyMap<number, string>;
}

type AnalysisDraft =
  { mode: 'basic'; grid: Score } | { mode: 'enhanced'; scores: EnhancedBeatScores };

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
    controls,
  } = usePlayback(audio, {
    directory,
    onSaving,
    mix: project.mix,
    onMix: (mix) => onUpdate(project.id, { mix }),
  });
  const duration = mediaDuration || project.duration;
  const { id, analysis, sections = NO_SECTIONS } = project;
  const grid = analysis ?? EMPTY_BEAT_GRID;
  const { beats, meter, downbeatIds, fixedMeasureGrouping } = grid;
  const analysisDone = analysis !== null;
  const replacementHintId = useId();
  const [mixerOpen, setMixerOpen] = useState(false);
  const mixerId = useId();
  const phase = controls.separation.phase;
  useEffect(() => {
    if (phase === 'ready' || phase === 'error') setMixerOpen(true);
  }, [phase]);
  const calibrationId = useId();
  const [calibrating, setCalibrating] = useState(false);
  const [halfTempo, setHalfTempo] = useState<HalfTempoEdit | null>(null);
  const [halfUndo, setHalfUndo] = useState<HalfTempoUndo | null>(null);
  const [notice, setNotice] = useState('');
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [analysisDraft, setAnalysisDraft] = useState<AnalysisDraft | null>(null);
  const [beatThreshold, setBeatThreshold] = useState(50);
  const [downbeatThreshold, setDownbeatThreshold] = useState(50);
  const analysisRequest = useRef<AbortController | null>(null);
  const analyzing = analysisRequest.current !== null;
  const initialized = useRef(false);
  const available = decoded !== null && mediaDuration > 0 && !loadError;
  const loading = !available && !loadError;
  const playLabel = loading ? '正在读取歌曲…' : playing ? '暂停' : '播放';
  const detecting = available && !analysisDone;
  const halfDraft = useMemo(
    () => halfTempo && previewHalfTempo(beats, halfTempo.phase, halfTempo.decisions),
    [beats, halfTempo],
  );
  const hasChords = beats.some((beat) => beat.chord.trim());
  const analysisPreview = useMemo<Score | null>(() => {
    if (!available || !analysisDraft) return null;
    if (analysisDraft.mode === 'basic') return analysisDraft.grid;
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
  const displayBeats = analysisPreview?.beats ?? halfDraft?.beats ?? beats;
  const halfDownbeatIds = useMemo(() => {
    if (!halfDraft || !downbeatIds) return undefined;
    const boundaries = new Set(downbeatIds);
    const times = beats.filter((beat) => boundaries.has(beat.id)).map((beat) => beat.time);
    return snapDownbeats(halfDraft.beats, times);
  }, [halfDraft, beats, downbeatIds]);
  const displayDownbeatIds = analysisPreview
    ? analysisPreview.downbeatIds
    : (halfDownbeatIds ?? downbeatIds);
  const hasDownbeatLayout = displayDownbeatIds !== undefined;
  const usesDetectedMeasures =
    hasDownbeatLayout &&
    !(analysisPreview ? analysisPreview.fixedMeasureGrouping : fixedMeasureGrouping);
  useEffect(() => () => analysisRequest.current?.abort(), [decoded, id]);
  const measures = useMemo(
    () =>
      measuresFor({
        beats: displayBeats,
        meter,
        downbeatIds: usesDetectedMeasures ? displayDownbeatIds : undefined,
      }),
    [displayBeats, meter, displayDownbeatIds, usesDetectedMeasures],
  );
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
      if (halfTempo || analysisDraft || analysisRequest.current) return;
      updateGrid({ beats: beats.map((beat) => (beat.id === id ? { ...beat, chord } : beat)) });
    },
    [beats, analysisDraft, halfTempo, updateGrid],
  );

  async function startAnalysis(mode: AnalysisMode) {
    if (!available || !decoded || detecting || analysisRequest.current || analysisDraft) return;
    const controller = new AbortController();
    analysisRequest.current = controller;
    const label = ANALYSIS_LABELS[mode];
    setAnalysisStatus(mode === 'enhanced' ? '正在加载分析模型…' : '正在进行基础分析…');
    try {
      if (mode === 'basic') {
        const grid = await detectBasicGrid(decoded, duration, controller.signal);
        if (controller.signal.aborted) return;
        if (!grid.beats.length) {
          setAnalysisStatus('基础分析未找到可用拍点。');
          return;
        }
        setAnalysisDraft({ mode, grid });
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
      if (analysisRequest.current === controller) analysisRequest.current = null;
    }
  }

  function cancelAnalysis() {
    analysisRequest.current?.abort();
    analysisRequest.current = null;
    setAnalysisDraft(null);
    setAnalysisStatus('');
  }

  function applyAnalysis() {
    if (!analysisDraft || !analysisPreview) return;
    const { mode } = analysisDraft;
    update({ analysis: { ...analysisPreview, meter, mode } });
    cancelAnalysis();
    setHalfUndo(null);
    setNotice(`已应用${ANALYSIS_LABELS[mode]}。`);
  }

  function toggleCalibration() {
    setHalfTempo(null);
    if (calibrating) cancelAnalysis();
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
    setHalfUndo(null);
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
    setHalfUndo(null);
    updateGrid({
      beats: remainingBeats,
      downbeatIds: remainingDownbeats,
      fixedMeasureGrouping: false,
    });
    setNotice('已删除该拍。');
  }

  function beginHalfTempo() {
    setHalfTempo({
      phase: 0,
      decisions: new Map(),
    });
    setNotice('');
  }

  function setChordDecision(id: number, decision: ChordDecision | undefined) {
    setHalfTempo((draft) => {
      if (!draft) return draft;
      const decisions = new Map(draft.decisions);
      if (decision === undefined) decisions.delete(id);
      else decisions.set(id, decision);
      return { ...draft, decisions };
    });
  }

  function applyHalfTempo() {
    if (!halfDraft || halfDraft.conflicts.some(({ decision }) => decision === undefined)) return;
    setHalfUndo({ beats, downbeatIds, movedChords: halfDraft.movedChords });
    setHalfTempo(null);
    updateGrid({
      beats: halfDraft.beats,
      downbeatIds: halfDownbeatIds,
    });
  }

  function undoHalfTempo() {
    if (!halfUndo) return;
    setHalfUndo(null);
    updateGrid({
      beats: restoreHalfTempoBeats(halfUndo.beats, beats, halfUndo.movedChords),
      downbeatIds: halfUndo.downbeatIds,
    });
    setNotice('已撤销节拍减半。');
  }

  return (
    <>
      <header className="transcription-header" aria-label="歌曲工具">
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
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 12H4m7-7-7 7 7 7" />
            </svg>
          </button>
        )}
        <div className="transcription-song">
          <h2 ref={headingRef} tabIndex={-1} title={id}>
            {id}
          </h2>
          <KeyControl
            key={id}
            audio={available ? decoded : null}
            value={project.songKey}
            onChange={(songKey) => update({ songKey })}
          />
        </div>
        <SongTools>
          <button
            type="button"
            className="mixer-toggle"
            disabled={!available}
            aria-busy={phase === 'processing' || phase === 'syncing'}
            data-active={controls.listening.mode === 'mix'}
            aria-expanded={mixerOpen}
            aria-controls={mixerOpen ? mixerId : undefined}
            onClick={() => setMixerOpen(!mixerOpen)}
          >
            分轨
          </button>
          <button
            type="button"
            className="transcription-calibration-toggle"
            disabled={!calibrating && (!available || detecting)}
            aria-expanded={calibrating}
            aria-controls={calibrating && available ? calibrationId : undefined}
            onClick={toggleCalibration}
          >
            节拍
          </button>
        </SongTools>
        {saveStatus}
      </header>
      <div className="transcription-transport" aria-label="播放控制">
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
          <ProgressBar time={time} duration={duration} disabled={!available} seek={seek} />
          <span>{formatTime(duration)}</span>
        </div>
      </div>
      {available && mixerOpen && (
        <div id={mixerId}>
          <StemMixer {...controls} />
        </div>
      )}
      {(loadError || playError) && (
        <p className="transcription-feedback" role="alert">
          {loadError || playError}
        </p>
      )}
      <section className="transcription-score" aria-label="和弦谱">
        {available && calibrating && (
          <section id={calibrationId} aria-label="节拍">
            {halfDraft ? (
              <HalfTempoPreview
                draft={halfDraft}
                onAlternative={() =>
                  setHalfTempo((draft) => draft && { ...draft, phase: draft.phase === 0 ? 1 : 0 })
                }
                onDecision={setChordDecision}
                onSeek={seek}
                onCancel={() => setHalfTempo(null)}
                onApply={applyHalfTempo}
              />
            ) : (
              <div className="transcription-calibration">
                {analysisDraft ? (
                  <>
                    <p role="status">
                      {analysisPreview
                        ? `${ANALYSIS_LABELS[analysisDraft.mode]}预览，共 ${analysisPreview.beats.length} 拍${analysisPreview.downbeatIds?.length ? `，${analysisPreview.downbeatIds.length} 个小节首拍` : ''}。`
                        : '当前门槛下不足两拍，请调低门槛。'}
                    </p>
                    {analysisDraft.mode === 'enhanced' && (
                      <div className="transcription-calibration-row">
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
                    {beats.length > 0 && (
                      <p id={replacementHintId}>
                        {hasChords
                          ? '应用后将替换当前拍点和节拍校准，并清除已填和弦。'
                          : '应用后将替换当前拍点和节拍校准。'}
                      </p>
                    )}
                    <div className="transcription-calibration-row">
                      <button type="button" onClick={cancelAnalysis}>
                        取消
                      </button>
                      <button
                        type="button"
                        className="transcription-primary"
                        disabled={!analysisPreview}
                        aria-describedby={beats.length > 0 ? replacementHintId : undefined}
                        onClick={applyAnalysis}
                      >
                        应用到谱面
                      </button>
                    </div>
                  </>
                ) : analyzing ? (
                  <div className="transcription-calibration-row">
                    <p role="status">{analysisStatus}</p>
                    <button type="button" onClick={cancelAnalysis}>
                      取消分析
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      className="transcription-calibration-row"
                      role="group"
                      aria-label="节拍分析"
                    >
                      <button type="button" onClick={() => void startAnalysis('basic')}>
                        {ANALYSIS_LABELS.basic}
                      </button>
                      <button type="button" onClick={() => void startAnalysis('enhanced')}>
                        {ANALYSIS_LABELS.enhanced}
                      </button>
                      {analysis && <p>当前使用{ANALYSIS_LABELS[analysis.mode]}。</p>}
                      <ModelHint kind="beat" />
                    </div>
                    {analysisStatus && <p role="status">{analysisStatus}</p>}
                    <div
                      className="transcription-calibration-row"
                      role="group"
                      aria-label="手动校准"
                    >
                      <select
                        aria-label="拍号"
                        value={usesDetectedMeasures ? 'detected' : meter}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value === 'detected') updateGrid({ fixedMeasureGrouping: false });
                          else
                            updateGrid({
                              meter: value as Meter,
                              fixedMeasureGrouping: hasDownbeatLayout,
                            });
                        }}
                      >
                        {hasDownbeatLayout && <option value="detected">按重拍划分</option>}
                        {(Object.keys(METERS) as Meter[]).map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                      {beats.length > 0 && (
                        <button type="button" disabled={beats.length < 2} onClick={beginHalfTempo}>
                          节拍减半
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        )}
        {!halfDraft && !analysisDraft && !analyzing && (notice || halfUndo) && (
          <div className="transcription-calibration-notice">
            <p className="transcription-feedback" role="status">
              {notice || '已应用节拍减半。'}
            </p>
            {halfUndo && (
              <button type="button" className="transcription-undo" onClick={undoHalfTempo}>
                撤销节拍减半
              </button>
            )}
          </div>
        )}
        {measures.length > 0 ? (
          <ScoreGrid
            measures={measures}
            sections={sections}
            beatsPerMeasure={usesDetectedMeasures ? undefined : METERS[meter]}
            activeBeat={activeBeat}
            playing={playing}
            previewing={Boolean(halfDraft || analysisDraft || analyzing)}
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
            <p role={detecting ? 'status' : undefined}>
              {detecting
                ? '正在进行基础分析…'
                : available
                  ? '当前谱面没有拍点。可以打开「节拍」选择分析方式。'
                  : '和弦格将在音频载入并检测节拍后出现。'}
            </p>
          </div>
        )}
      </section>
    </>
  );
}

function ProgressBar({
  time,
  duration,
  disabled,
  seek,
}: {
  time: number;
  duration: number;
  disabled: boolean;
  seek: (seconds: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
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
      {hover !== null && (
        <span aria-hidden="true" style={{ left: hover * 100 + '%' }}>
          {formatTime(hover * duration)}
        </span>
      )}
    </div>
  );
}

function SongTools({ children }: { children: React.ReactNode }) {
  const [compact, setCompact] = useState(
    () => window.matchMedia?.('(max-width: 640px)').matches ?? false,
  );
  const toolsId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 640px)');
    const resize = () => setCompact(query.matches);
    query?.addEventListener('change', resize);
    return () => query?.removeEventListener('change', resize);
  }, []);
  if (!compact) return <div className="song-tools">{children}</div>;
  return (
    <>
      <button className="song-more" type="button" aria-label="更多工具" popoverTarget={toolsId}>
        <svg width="22" height="18" viewBox="0 0 22 18" fill="currentColor" aria-hidden="true">
          {[4, 11, 18].map((x) => (
            <circle key={x} cx={x} cy="9" r="1.7" />
          ))}
        </svg>
      </button>
      <div
        className="song-tools"
        id={toolsId}
        ref={panel}
        popover="auto"
        onClick={(event) => {
          if ((event.target as Element).closest('button')) panel.current?.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}
