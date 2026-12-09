import FFT from 'music-tempo/src/FFT.js';
import { BEAT_THIS_WINDOW_FRAMES, beatThisWindows } from './beatThisWindows';

const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const assets = 'https://huggingface.co/musetric/beat-this-onnx/resolve/2530870/';
// Match the log-mel input documented by huggingface.co/musetric/beat-this-onnx.
const frameSize = 1024;
const hop = 441; // 20 ms at 22,050 Hz.
const bands = 128;

async function loadAsset(name: string) {
  const url = assets + name;
  const cache = await caches.open('beat-this-2530870').catch(() => undefined);
  const cached = await cache?.match(url);
  if (cached) return cached.arrayBuffer();
  const response = await fetch(url);
  if (!response.ok) throw new Error('Model download failed');
  await cache?.put(url, response.clone()).catch(() => undefined);
  return response.arrayBuffer();
}

function logMel(pcm: Float32Array, filters: Float32Array) {
  const frames = Math.floor(pcm.length / hop) + 1;
  const features = new Float32Array(frames * bands);
  const real = new Float64Array(frameSize);
  const imaginary = new Float64Array(frameSize);
  const hann = real.map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frameSize));
  const mel = new Float64Array(bands);
  // The centered FFT reflects waveform samples beyond the song edges.
  const reflectionPeriod = 2 * (pcm.length - 1);
  for (let frame = 0; frame < frames; frame++) {
    imaginary.fill(0);
    for (let i = 0; i < frameSize; i++) {
      const index = Math.abs(frame * hop + i - frameSize / 2) % reflectionPeriod;
      real[i] = pcm[Math.min(index, reflectionPeriod - index)] * hann[i];
    }
    FFT.getSpectrum(real, imaginary);
    mel.fill(0);
    for (let bin = 0; bin <= frameSize / 2; bin++) {
      const magnitude = real[bin] / Math.sqrt(frameSize);
      for (let band = 0; band < bands; band++) {
        mel[band] += magnitude * filters[bin * bands + band];
      }
    }
    features.set(
      mel.map((value) => Math.log1p(1000 * value)),
      frame * bands,
    );
  }
  return features;
}

self.onmessage = async ({ data: pcm }: MessageEvent<Float32Array>) => {
  try {
    if (pcm.length < hop) throw new Error('Audio is too short');
    const moduleUrl = runtime + 'ort.webgpu.bundle.min.mjs';
    const ort = await import(/* @vite-ignore */ moduleUrl);
    ort.env.wasm.wasmPaths = runtime;
    ort.env.wasm.numThreads = 1;
    const [model, filterBytes] = await Promise.all([
      loadAsset('beat_this.onnx'),
      loadAsset('mel-filterbank.bin'),
    ]);
    const session = await ort.InferenceSession.create(model, {
      executionProviders: 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'],
    });
    self.postMessage({ running: true });
    const features = logMel(pcm, new Float32Array(filterBytes));
    const frames = features.length / bands;
    const beat = new Float32Array(frames);
    const downbeat = new Float32Array(frames);
    const window = new Float32Array(BEAT_THIS_WINDOW_FRAMES * bands);
    for (const { inputStart, outputStart, outputEnd } of beatThisWindows(frames)) {
      const firstFrame = Math.max(0, inputStart);
      const lastFrame = Math.min(frames, inputStart + BEAT_THIS_WINDOW_FRAMES);
      // Zero-pad missing spectrogram frames, including the leading border and short final inputs.
      window.fill(0);
      window.set(
        features.subarray(firstFrame * bands, lastFrame * bands),
        (firstFrame - inputStart) * bands,
      );
      const output = await session.run({
        spect: new ort.Tensor('float32', window, [1, BEAT_THIS_WINDOW_FRAMES, bands]),
      });
      const from = outputStart - inputStart;
      const to = outputEnd - inputStart;
      beat.set(output.beat.data.subarray(from, to), outputStart);
      downbeat.set(output.downbeat.data.subarray(from, to), outputStart);
      output.beat.dispose();
      output.downbeat.dispose();
    }
    await session.release();
    self.postMessage({ beat, downbeat }, { transfer: [beat.buffer, downbeat.buffer] });
  } catch {
    self.postMessage({ failed: true });
  }
};
