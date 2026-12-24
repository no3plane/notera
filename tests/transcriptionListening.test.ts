import { expect, it } from 'vitest';
import { stemWave } from '../src/features/chordTranscription/stemWave';

it('packs all four stems into separate synchronized channels without wrapping loud samples', async () => {
  const track = (left: number[], right: number[]) => ({
    left: Float32Array.from(left),
    right: Float32Array.from(right),
  });
  const wav = stemWave({
    bass: track([1, -2], [0, -1]),
    other: track([0, 1], [0, 2]),
    drums: track([1, 0], [1, 0]),
    vocals: track([0, -1], [0, -1]),
  });
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(wav);
  });
  const view = new DataView(bytes);
  expect(view.getUint32(24, true)).toBe(44100);
  expect(view.getUint16(22, true)).toBe(4);
  expect(view.getUint32(40, true)).toBe(16);
  expect([...new Int16Array(bytes, 44)]).toEqual([16384, 0, 32767, 0, -32767, 32767, 0, -32767]);
});
