type Track = { left: Float32Array; right: Float32Array };

export const stems = ['bass', 'other', 'drums', 'vocals'] as const;
export type Stem = (typeof stems)[number];

// One four-channel transport keeps the mono stems sample-aligned during seeks and slow playback.
export function stemWave(tracks: Record<Stem, Track>) {
  const stride = stems.length * 2;
  const size = tracks.bass.left.length * stride;
  const bytes = new ArrayBuffer(44 + size);
  const view = new DataView(bytes);
  const word = (at: number, value: number) => view.setUint16(at, value, true);
  const long = (at: number, value: number) => view.setUint32(at, value, true);
  const tag = (at: number, name: string) =>
    [...name].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  long(4, 36 + size);
  tag(8, 'WAVEfmt ');
  long(16, 16);
  word(20, 1);
  word(22, stems.length);
  long(24, 44100);
  long(28, 44100 * stride);
  word(32, stride);
  word(34, 16);
  tag(36, 'data');
  long(40, size);
  function write(track: Track, offset: number) {
    for (let i = 0; i < track.left.length; i++) {
      const sample = (track.left[i] + track.right[i]) / 2;
      view.setInt16(
        offset + stride * i,
        Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
        true,
      );
    }
  }
  stems.forEach((stem, index) => write(tracks[stem], 44 + 2 * index));
  return new Blob([bytes], { type: 'audio/wav' });
}
