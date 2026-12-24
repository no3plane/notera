import { readFile, writeFile, removeIfPresent } from './projects';
import { stems, stemWave, type Stem } from './stemWave';

const rate = 48000;
const frame = 960; // 20 ms per Opus packet
const config: AudioEncoderConfig = {
  codec: 'opus',
  sampleRate: rate,
  numberOfChannels: 1,
  bitrate: 48000,
  opus: { frameDuration: 20000 },
};
const text = new TextEncoder();

// Ogg uses a non-reflected CRC with an initial value of zero.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i << 24;
  for (let bit = 0; bit < 8; bit++) n = (n << 1) ^ (n & 0x80000000 ? 0x04c11db7 : 0);
  return n;
});

function page(sequence: number, flags: number, granule: number, packets: Uint8Array[]) {
  const segments: number[] = [];
  for (const packet of packets) {
    let left = packet.length;
    while (left >= 255) {
      segments.push(255);
      left -= 255;
    }
    segments.push(left);
  }
  const data = new Uint8Array(27 + segments.length + packets.reduce((sum, p) => sum + p.length, 0));
  const view = new DataView(data.buffer);
  data.set(text.encode('OggS'));
  data[5] = flags;
  view.setBigUint64(6, BigInt(granule), true);
  view.setUint32(14, 1, true);
  view.setUint32(18, sequence, true);
  data[26] = segments.length;
  data.set(segments, 27);
  let offset = 27 + segments.length;
  for (const packet of packets) {
    data.set(packet, offset);
    offset += packet.length;
  }
  let crc = 0;
  for (const byte of data) crc = (crc << 8) ^ crcTable[(crc >>> 24) ^ byte];
  view.setUint32(22, crc, true);
  return data;
}

async function encode(samples: Float32Array) {
  const packets: Uint8Array[] = [];
  let header: Uint8Array | undefined;
  let failure: DOMException | undefined;
  const encoder = new AudioEncoder({
    error: (e) => {
      failure = e;
    },
    output(chunk, meta) {
      const desc = meta?.decoderConfig?.description;
      if (desc)
        header = ArrayBuffer.isView(desc)
          ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength)
          : new Uint8Array(desc);
      const packet = new Uint8Array(chunk.byteLength);
      chunk.copyTo(packet);
      packets.push(packet);
    },
  });
  try {
    encoder.configure(config);
    // Include a final frame of padding for the encoder's lookahead.
    for (let i = 0; i < samples.length + frame; i += frame) {
      const data = new Float32Array(frame);
      data.set(samples.subarray(i, i + frame));
      const audio = new AudioData({
        format: 'f32',
        numberOfChannels: 1,
        sampleRate: rate,
        numberOfFrames: frame,
        timestamp: (i / frame) * 20000,
        data,
      });
      try {
        encoder.encode(audio);
      } finally {
        audio.close();
      }
      if (encoder.encodeQueueSize > 100)
        await new Promise<void>((resolve) => setTimeout(resolve, 5));
      if (failure) throw failure;
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (!header || header.length < 19) throw Error('Missing OpusHead');
  const end = samples.length + header[10] + 256 * header[11];
  const count = Math.ceil(end / frame);
  if (packets.length < count) throw Error('Incomplete Opus stream');
  const tags = new Uint8Array(16);
  tags.set(text.encode('OpusTags'));
  const pages = [page(0, 2, 0, [header]), page(1, 0, 0, [tags])];
  for (let i = 0; i < count; i += 32) {
    const next = Math.min(i + 32, count);
    pages.push(
      page(
        pages.length,
        next === count ? 4 : 0,
        Math.min(next * frame, end),
        packets.slice(i, next),
      ),
    );
  }
  return new Blob(pages, { type: 'audio/ogg; codecs=opus' });
}

type Directory = FileSystemDirectoryHandle;
export async function saveStems(dir: Directory, wav: Blob) {
  if (!globalThis.AudioEncoder || !(await AudioEncoder.isConfigSupported(config)).supported)
    throw Error('浏览器不支持 Opus 编码，本次分轨仅可临时播放。');
  const audio = await new OfflineAudioContext(4, 1, rate).decodeAudioData(await wav.arrayBuffer());
  const files: Blob[] = [];
  for (const [i] of stems.entries()) files.push(await encode(audio.getChannelData(i)));
  const folder = await dir.getDirectoryHandle('stems', { create: true });
  // Write bass last so an interrupted replacement never mixes generations.
  await removeIfPresent(folder, 'bass.opus');
  for (const i of [1, 2, 3, 0]) await writeFile(folder, stems[i] + '.opus', files[i]);
}

export async function loadStems(dir: Directory) {
  try {
    const folder = await dir.getDirectoryHandle('stems');
    const context = new OfflineAudioContext(1, 1, 44100);
    const tracks = {} as Record<Stem, { left: Float32Array; right: Float32Array }>;
    for (const key of stems) {
      const file = await readFile(folder, key + '.opus');
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      const data = buffer.getChannelData(0);
      if (key !== 'bass' && data.length !== tracks.bass.left.length) throw Error('分轨长度不一致');
      tracks[key] = { left: data, right: data };
    }
    return stemWave(tracks);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotFoundError') return null;
    throw e;
  }
}
