const beatBase = 'https://huggingface.co/musetric/beat-this-onnx/resolve/2530870/';
export const beatModel = { cache: 'beat-this-2530870', url: beatBase + 'beat_this.onnx' };
export const beatFilters = { cache: beatModel.cache, url: beatBase + 'mel-filterbank.bin' };
export const stemModel = {
  cache: 'demucs-92e33df',
  url: 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx',
};

const keyBase = 'https://huggingface.co/musetric/skey-onnx/resolve/main/';
export const keyModel = { cache: 'skey-v1', url: keyBase + 'skey.onnx' };
export const keyConfig = { cache: keyModel.cache, url: keyBase + 'config.json' };

export async function openModelCache(name: string) {
  try {
    return await globalThis.caches?.open(name);
  } catch {
    return undefined;
  }
}

export async function loadAsset(asset: typeof beatModel, onDownload?: () => void) {
  const cache = await openModelCache(asset.cache);
  const cached = await cache?.match(asset.url).catch(() => undefined);
  if (cached) return cached.arrayBuffer();
  onDownload?.();
  const response = await fetch(asset.url);
  if (!response.ok) throw new Error('Model download failed');
  const bytes = await response.arrayBuffer();
  await cache?.put(asset.url, new Response(bytes)).catch(() => undefined);
  return bytes;
}

const runtime = 'https://unpkg.com/onnxruntime-web@1.31.1/dist/';

export async function loadOnnxRuntime(backend: 'webgpu' | 'wasm') {
  const url = runtime + 'ort.' + backend + '.bundle.min.mjs';
  const ort = await import(/* @vite-ignore */ url);
  ort.env.wasm.wasmPaths = runtime;
  ort.env.wasm.numThreads = 1;
  return ort;
}
