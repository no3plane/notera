function monoSamples(audio: AudioBuffer): Float32Array<ArrayBuffer> {
  const pcm = new Float32Array(audio.length);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < pcm.length; i++) pcm[i] += samples[i] / audio.numberOfChannels;
  }
  return pcm;
}

export interface BeatAnalysis {
  bpm: number | null;
  times: number[];
}

export function analyzeBeats(audio: AudioBuffer, signal: AbortSignal): Promise<BeatAnalysis> {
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
    worker.onmessage = ({ data }: MessageEvent<BeatAnalysis>) => {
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
  onRunning: () => void,
): Promise<EnhancedBeatScores> {
  const sampleRate = 22050;
  let pcm = monoSamples(audio);
  if (audio.sampleRate !== sampleRate) {
    const context = new OfflineAudioContext(
      1,
      Math.round((audio.length * sampleRate) / audio.sampleRate),
      sampleRate,
    );
    const mono = context.createBuffer(1, audio.length, audio.sampleRate);
    mono.copyToChannel(pcm, 0);
    const source = context.createBufferSource();
    source.buffer = mono;
    source.connect(context.destination);
    source.start();
    pcm = (await context.startRendering()).getChannelData(0).slice();
  }
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./beatThis.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      signal.removeEventListener('abort', abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(signal.reason);
    };
    const fail = () => {
      finish();
      reject(new Error('增强节拍分析失败'));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.running) {
        onRunning();
      } else if (data.failed) {
        fail();
      } else {
        finish();
        resolve(data);
      }
    };
    worker.postMessage(pcm, [pcm.buffer]);
  });
}
