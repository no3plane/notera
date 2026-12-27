import { monoSamples, runAudioAnalysis } from './audioAnalysis';
export function analyzeBeats(audio: AudioBuffer, signal: AbortSignal): Promise<number[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = new Worker(new URL('./beatAnalysis.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<number[]>) => {
      finish();
      resolve(data);
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || '节拍分析无法启动。'));
    };
    const pcm = monoSamples(audio);
    try {
      worker.postMessage({ pcm, sampleRate: audio.sampleRate }, [pcm.buffer]);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

export interface EnhancedBeatScores {
  beat: Float32Array;
  downbeat: Float32Array;
}

export function beatPeakTimes(scores: Float32Array, minimumScore = 50): number[] {
  // The slider uses a sigmoid scale. A setting of 50 is the reference logit cutoff of zero.
  const ratio = minimumScore / 100;
  const threshold = Math.log(ratio / (1 - ratio));
  const frames: number[] = [];
  let adjacentCount = 0;
  for (let i = 0; i < scores.length; i++) {
    const value = scores[i];
    if (!(value > threshold)) continue;
    const neighbors = scores.subarray(Math.max(0, i - 3), i + 4);
    if (neighbors.some((other) => other > value)) continue;
    const previous = frames.at(-1);
    // The reference combines adjacent peak frames at their fractional center.
    if (previous !== undefined && i - previous <= 1) {
      adjacentCount++;
      frames[frames.length - 1] = previous + (i - previous) / adjacentCount;
    } else {
      frames.push(i);
      adjacentCount = 1;
    }
  }
  return frames.map((frame) => frame / 50);
}

export async function analyzeEnhancedBeats(
  audio: AudioBuffer,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<EnhancedBeatScores> {
  return runAudioAnalysis(
    audio,
    signal,
    onProgress,
    () => new Worker(new URL('./beatThis.worker.ts', import.meta.url), { type: 'module' }),
    '增强节拍分析失败',
  );
}
