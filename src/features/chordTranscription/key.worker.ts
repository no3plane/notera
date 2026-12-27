import { keyModel, keyConfig, loadAsset, loadOnnxRuntime } from './modelAssets';
import { normalizePeak, readKey } from './keyDetection';

self.onmessage = async ({ data: pcm }: MessageEvent<Float32Array>) => {
  try {
    normalizePeak(pcm);
    const [ort, model, config] = await Promise.all([
      loadOnnxRuntime('wasm'),
      loadAsset(keyModel, () => self.postMessage({ progress: '正在下载调性模型（约 330 KB）…' })),
      loadAsset(keyConfig),
    ]);
    const { keyMap } = JSON.parse(new TextDecoder().decode(config));
    self.postMessage({ progress: '正在本机识别全曲调性…' });
    const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    const { probs } = await session.run({ audio: new ort.Tensor('float32', pcm, [1, pcm.length]) });
    self.postMessage(readKey(probs.data, keyMap));
  } catch (error) {
    console.error(error);
    self.postMessage({ failed: true });
  }
};
