declare module 'music-tempo' {
  export default class MusicTempo {
    constructor(
      pcm: Float32Array,
      options: { bufferSize: number; hopSize: number; timeStep: number; maxBeatInterval: number },
    );
    tempo: string | number;
    beats: number[];
  }
}

declare module 'music-tempo/src/FFT.js' {
  export default class FFT {
    static getSpectrum(real: Float64Array, imaginary: Float64Array): void;
  }
}
