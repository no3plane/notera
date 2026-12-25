// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ecb } from '@noble/ciphers/aes.js';
import { decodeNcm } from '../src/features/chordTranscription/ncm';
import { importSong, listProjects } from '../src/features/chordTranscription/projects';

const CORE_KEY = new Uint8Array([
  0x68, 0x7a, 0x48, 0x52, 0x41, 0x6d, 0x73, 0x6f, 0x35, 0x6b, 0x49, 0x6e, 0x62, 0x61, 0x78, 0x57,
]);
const META_KEY = new Uint8Array([
  0x23, 0x31, 0x34, 0x6c, 0x6a, 0x6b, 0x5f, 0x21, 0x5c, 0x5d, 0x26, 0x30, 0x55, 0x3c, 0x27, 0x28,
]);

function buildNcm(options: {
  audio: Uint8Array;
  meta?: Record<string, unknown> | null;
  rc4Key?: Uint8Array;
  image?: Uint8Array;
  imageSpace?: number;
}): Uint8Array<ArrayBuffer> {
  const rc4Key = options.rc4Key ?? new TextEncoder().encode('test-rc4-key-123456');
  const keyPlain = new Uint8Array(17 + rc4Key.length);
  keyPlain.set(new TextEncoder().encode('neteasecloudmusic'), 0);
  keyPlain.set(rc4Key, 17);
  const keyEncrypted = ecb(CORE_KEY).encrypt(keyPlain);
  for (let i = 0; i < keyEncrypted.length; i++) keyEncrypted[i] ^= 0x64;

  let metaEncrypted = new Uint8Array(0);
  if (options.meta !== null) {
    const json = 'music:' + JSON.stringify(options.meta ?? { format: 'mp3', musicName: 'Test' });
    const metaCipher = ecb(META_KEY).encrypt(new TextEncoder().encode(json));
    let binary = '';
    for (const byte of metaCipher) binary += String.fromCharCode(byte);
    const metaText = "163 key(Don't modify):" + btoa(binary);
    metaEncrypted = new TextEncoder().encode(metaText);
    for (let i = 0; i < metaEncrypted.length; i++) metaEncrypted[i] ^= 0x63;
  }

  const image = options.image ?? new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  const imageSpace = options.imageSpace ?? 0;
  const imageBlockLen = imageSpace >= image.length ? imageSpace : image.length;

  // Encrypt audio with NetEase modified RC4 stream
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = i;
  let c = 0;
  let lastByte = 0;
  let keyOffset = 0;
  for (let i = 0; i < 256; i++) {
    const swap = box[i];
    c = (swap + lastByte + rc4Key[keyOffset]) & 0xff;
    keyOffset = (keyOffset + 1) % rc4Key.length;
    box[i] = box[c];
    box[c] = swap;
    lastByte = c;
  }
  const encryptedAudio = new Uint8Array(options.audio.length);
  for (let i = 0; i < options.audio.length; i++) {
    const j = (i + 1) & 0xff;
    encryptedAudio[i] = options.audio[i] ^ box[(box[j] + box[(box[j] + j) & 0xff]) & 0xff];
  }

  const totalLen =
    10 +
    4 +
    keyEncrypted.length +
    4 +
    metaEncrypted.length +
    13 +
    imageBlockLen +
    encryptedAudio.length;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  let offset = 0;

  out.set(new TextEncoder().encode('CTENFDAM'), offset);
  offset += 10;

  view.setUint32(offset, keyEncrypted.length, true);
  offset += 4;
  out.set(keyEncrypted, offset);
  offset += keyEncrypted.length;

  view.setUint32(offset, metaEncrypted.length, true);
  offset += 4;
  out.set(metaEncrypted, offset);
  offset += metaEncrypted.length;

  // 4-byte CRC32 + 1-byte gap + 4-byte imageSpace + 4-byte imageSize
  offset += 5;
  view.setUint32(offset, imageSpace, true);
  offset += 4;
  view.setUint32(offset, image.length, true);
  offset += 4;
  out.set(image, offset);
  offset += imageBlockLen;

  out.set(encryptedAudio, offset);
  return out;
}

function directory(name = '工作区'): FileSystemDirectoryHandle {
  const children = new Map<string, FileSystemDirectoryHandle | FileSystemFileHandle>();
  function missing(): never {
    throw new DOMException('Missing', 'NotFoundError');
  }
  return {
    name,
    kind: 'directory',
    async *keys() {
      yield* children.keys();
    },
    async *values() {
      yield* children.values();
    },
    async getDirectoryHandle(id: string, options?: { create: boolean }) {
      if (!children.has(id) && options?.create) children.set(id, directory(id));
      return children.get(id) ?? missing();
    },
    async getFileHandle(id: string, options?: { create: boolean }) {
      if (!children.has(id) && options?.create) {
        let data = new File([], id);
        children.set(id, {
          name: id,
          kind: 'file',
          getFile: async () => data,
          createWritable: async () => ({
            write: async (value: Blob | string) => {
              data = new File([value], id);
            },
            close: async () => {},
          }),
        } as unknown as FileSystemFileHandle);
      }
      return children.get(id) ?? missing();
    },
    async removeEntry(id: string) {
      if (!children.delete(id)) missing();
    },
  } as unknown as FileSystemDirectoryHandle;
}

describe('ncm decoding', () => {
  it('decodes legacy NCM containing MP3 audio', async () => {
    const mp3 = new Uint8Array(512);
    mp3.set([0x49, 0x44, 0x33, 0x03, 0x00], 0); // ID3v2 header
    for (let i = 5; i < mp3.length; i++) mp3[i] = i & 0xff;

    const ncm = buildNcm({ audio: mp3, meta: { format: 'mp3' }, imageSpace: 0 });
    const decoded = await decodeNcm(new Blob([ncm]));

    expect(decoded.ext).toBe('mp3');
    expect(decoded.audio.type).toBe('audio/mpeg');
    expect(new Uint8Array(await decoded.audio.arrayBuffer())).toEqual(mp3);
  });

  it('decodes newer NCM with padded imageSpace and FLAC audio', async () => {
    const flac = new Uint8Array(600);
    flac.set([0x66, 0x4c, 0x61, 0x43], 0); // "fLaC"
    for (let i = 4; i < flac.length; i++) flac[i] = (i * 7) & 0xff;

    const ncm = buildNcm({
      audio: flac,
      meta: { format: 'flac' },
      image: new Uint8Array([1, 2, 3, 4]),
      imageSpace: 20, // larger than image.length to simulate padded cover frame
    });
    const decoded = await decodeNcm(new Blob([ncm]));

    expect(decoded.ext).toBe('flac');
    expect(decoded.audio.type).toBe('audio/flac');
    expect(new Uint8Array(await decoded.audio.arrayBuffer())).toEqual(flac);
  });

  it('falls back to audio magic sniffing when metadata is absent', async () => {
    const flac = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x00, 0x00, 0x00, 0x22]);
    const ncm = buildNcm({ audio: flac, meta: null });
    const decoded = await decodeNcm(new Blob([ncm]));

    expect(decoded.ext).toBe('flac');
    expect(new Uint8Array(await decoded.audio.arrayBuffer())).toEqual(flac);
  });

  it('imports .ncm files as decrypted audio and leaves no empty folder on failure', async () => {
    const root = directory();
    const mp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x11, 0x22, 0x33, 0x44]);
    const validFile = new File([buildNcm({ audio: mp3, meta: { format: 'mp3' } })], '夜曲.ncm');

    const song = await importSong(root, validFile);
    expect(song.project.id).toBe('夜曲');
    expect(song.project.audioName).toBe('original.mp3');
    expect(new Uint8Array(await song.audio.arrayBuffer())).toEqual(mp3);

    const invalidFile = new File(['not-an-ncm-file'], '坏文件.ncm');
    await expect(importSong(root, invalidFile)).rejects.toThrow('无法解析该 NCM 文件');
    expect((await listProjects(root)).projects).toHaveLength(1);
  });
});
