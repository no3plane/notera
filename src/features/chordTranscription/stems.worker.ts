import { stemWave } from './stemWave';

const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const library = 'https://cdn.jsdelivr.net/npm/demucs-web@1.0.2/+esm';
const model =
  'https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx';
const progress = (progress: string) => self.postMessage({ progress });

async function weights() {
  const cache = await globalThis.caches?.open('demucs-92e33df').catch(() => undefined);
  const cached = await cache?.match(model);
  if (cached) return cached.arrayBuffer();
  progress('正在下载分轨模型（约 181 MB）…');
  const response = await fetch(model);
  if (!response.ok) throw new Error('Model unavailable');
  const bytes = await response.arrayBuffer();
  await cache?.put(model, new Response(bytes)).catch(() => undefined);
  return bytes;
}

self.onmessage = async ({
  data: { left, right },
}: MessageEvent<{ left: Float32Array; right: Float32Array }>) => {
  try {
    const [{ DemucsProcessor }, bytes] = await Promise.all([
      import(/* @vite-ignore */ library),
      weights(),
    ]);
    async function run(adapter?: GPUAdapter) {
      const label = adapter ? 'GPU 优先' : 'CPU';
      progress(label + ' · 正在初始化分轨模型…');
      const url = runtime + (adapter ? 'ort.webgpu.bundle.min.mjs' : 'ort.wasm.bundle.min.mjs');
      const ort = await import(/* @vite-ignore */ url);
      ort.env.wasm.wasmPaths = runtime;
      ort.env.wasm.numThreads = 1;
      if (adapter) ort.env.webgpu.adapter = adapter;
      const processor = new DemucsProcessor({
        ort,
        sessionOptions: { executionProviders: adapter ? ['webgpu', 'wasm'] : ['wasm'] },
        onProgress: ({ currentSegment }: { currentSegment: number }) => {
          const fraction = (currentSegment * Math.floor(343980 * 0.75)) / left.length;
          progress(label + ' · 正在分离四轨 ' + Math.min(99, Math.round(100 * fraction)) + '%');
        },
      });
      const session = await processor.loadModel(bytes);
      try {
        progress(label + ' · 正在分离四轨 0%');
        return stemWave(await processor.separate(left, right));
      } finally {
        await session.release().catch(() => {});
      }
    }

    try {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter && !adapter.info?.isFallbackAdapter) {
        self.postMessage({ wav: await run(adapter) });
        return;
      }
    } catch (error) {
      console.warn('WebGPU 分轨失败，改用 CPU', error);
    }
    self.postMessage({ wav: await run() });
  } catch (error) {
    console.error(error);
    self.postMessage({ error: true });
  }
};
