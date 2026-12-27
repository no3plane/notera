export function monoSamples(audio: AudioBuffer): Float32Array<ArrayBuffer> {
  const pcm = new Float32Array(audio.length);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < pcm.length; i++) pcm[i] += samples[i] / audio.numberOfChannels;
  }
  return pcm;
}

async function mono22050(audio: AudioBuffer, signal: AbortSignal) {
  signal.throwIfAborted();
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

  return pcm;
}

export async function runAudioAnalysis<T>(
  audio: AudioBuffer,
  signal: AbortSignal,
  onProgress: (message: string) => void,
  createWorker: () => Worker,
  failure: string,
): Promise<T> {
  const pcm = await mono22050(audio, signal);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = createWorker();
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
      reject(new Error(failure));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        onProgress(data.progress);
      } else if (data.failed) {
        fail();
      } else {
        finish();
        resolve(data);
      }
    };
    try {
      worker.postMessage(pcm, [pcm.buffer]);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
