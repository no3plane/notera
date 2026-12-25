import { ecb } from '@noble/ciphers/aes.js';

const NCM_MAGIC = new Uint8Array([0x43, 0x54, 0x45, 0x4e, 0x46, 0x44, 0x41, 0x4d]); // "CTENFDAM"
const CORE_KEY = new Uint8Array([
  0x68, 0x7a, 0x48, 0x52, 0x41, 0x6d, 0x73, 0x6f, 0x35, 0x6b, 0x49, 0x6e, 0x62, 0x61, 0x78, 0x57,
]);
const META_KEY = new Uint8Array([
  0x23, 0x31, 0x34, 0x6c, 0x6a, 0x6b, 0x5f, 0x21, 0x5c, 0x5d, 0x26, 0x30, 0x55, 0x3c, 0x27, 0x28,
]);

const KEY_PREFIX = 'neteasecloudmusic';
const META_B64_PREFIX = "163 key(Don't modify):";
const META_JSON_PREFIX = 'music:';

const MIME_BY_EXT: Record<string, string> = {
  flac: 'audio/flac',
  mp3: 'audio/mpeg',
};

export interface DecodedNcm {
  audio: Blob;
  ext: string;
}

export function isNcmBytes(bytes: Uint8Array): boolean {
  if (bytes.length < NCM_MAGIC.length) return false;
  for (let i = 0; i < NCM_MAGIC.length; i++) {
    if (bytes[i] !== NCM_MAGIC[i]) return false;
  }
  return true;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function buildKeyStream(rc4Key: Uint8Array): Uint8Array {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = i;

  let c = 0;
  let lastByte = 0;
  let keyOffset = 0;
  for (let i = 0; i < 256; i++) {
    const swap = box[i];
    c = (swap + lastByte + rc4Key[keyOffset]) & 0xff;
    keyOffset++;
    if (keyOffset >= rc4Key.length) keyOffset = 0;
    box[i] = box[c];
    box[c] = swap;
    lastByte = c;
  }

  const keyStream = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const j = (i + 1) & 0xff;
    keyStream[i] = box[(box[j] + box[(box[j] + j) & 0xff]) & 0xff];
  }
  return keyStream;
}

function sniffAudioFormat(audio: Uint8Array): string | null {
  if (
    audio.length >= 4 &&
    audio[0] === 0x66 &&
    audio[1] === 0x4c &&
    audio[2] === 0x61 &&
    audio[3] === 0x43
  ) {
    return 'flac';
  }
  if (audio.length >= 3 && audio[0] === 0x49 && audio[1] === 0x44 && audio[2] === 0x33) {
    return 'mp3';
  }
  if (audio.length >= 2 && audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0) {
    return 'mp3';
  }
  return null;
}

function parseMetaFormat(metaBytes: Uint8Array): string | null {
  try {
    const xored = new Uint8Array(metaBytes.length);
    for (let i = 0; i < metaBytes.length; i++) xored[i] = metaBytes[i] ^ 0x63;
    const text = new TextDecoder().decode(xored);
    if (!text.startsWith(META_B64_PREFIX)) return null;
    const cipher = decodeBase64(text.slice(META_B64_PREFIX.length));
    const plain = ecb(META_KEY).decrypt(cipher);
    const jsonText = new TextDecoder().decode(plain);
    if (!jsonText.startsWith(META_JSON_PREFIX)) return null;
    const meta = JSON.parse(jsonText.slice(META_JSON_PREFIX.length)) as { format?: unknown };
    if (typeof meta.format === 'string' && /^[a-z0-9]+$/i.test(meta.format)) {
      return meta.format.toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

export async function decodeNcm(file: Blob): Promise<DecodedNcm> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14 || !isNcmBytes(bytes)) {
    throw Error('无法解析该 NCM 文件，请确认文件完整。');
  }

  const view = new DataView(buffer);
  let offset = 10; // 8-byte magic + 2-byte gap

  const keyLen = view.getUint32(offset, true);
  offset += 4;
  if (keyLen === 0 || offset + keyLen > bytes.length) {
    throw Error('无法解析该 NCM 文件，密钥数据损坏。');
  }

  const keyData = new Uint8Array(keyLen);
  for (let i = 0; i < keyLen; i++) keyData[i] = bytes[offset + i] ^ 0x64;
  offset += keyLen;

  let decryptedKey: Uint8Array;
  try {
    decryptedKey = ecb(CORE_KEY).decrypt(keyData);
  } catch {
    throw Error('无法解析该 NCM 文件，密钥解密失败。');
  }

  const keyHeader = new TextDecoder().decode(decryptedKey.subarray(0, KEY_PREFIX.length));
  if (keyHeader !== KEY_PREFIX || decryptedKey.length <= KEY_PREFIX.length) {
    throw Error('无法解析该 NCM 文件，密钥格式无效。');
  }
  const rc4Key = decryptedKey.subarray(KEY_PREFIX.length);

  if (offset + 4 > bytes.length) {
    throw Error('无法解析该 NCM 文件，文件已截断。');
  }
  const metaLen = view.getUint32(offset, true);
  offset += 4;
  if (offset + metaLen > bytes.length) {
    throw Error('无法解析该 NCM 文件，元数据长度异常。');
  }
  const metaFormat = metaLen > 0 ? parseMetaFormat(bytes.subarray(offset, offset + metaLen)) : null;
  offset += metaLen;

  // 4-byte CRC32 + 1-byte gap + 4-byte image space + 4-byte image size
  if (offset + 13 > bytes.length) {
    throw Error('无法解析该 NCM 文件，文件已截断。');
  }
  offset += 5;
  const imageSpace = view.getUint32(offset, true);
  offset += 4;
  const imageSize = view.getUint32(offset, true);
  offset += 4;
  const imageSkip = imageSpace >= imageSize ? imageSpace : imageSize;
  if (offset + imageSkip > bytes.length) {
    throw Error('无法解析该 NCM 文件，封面数据长度异常。');
  }
  offset += imageSkip;

  if (offset >= bytes.length) {
    throw Error('无法解析该 NCM 文件，未包含音频数据。');
  }

  // Decrypt audio payload in-place to avoid doubling memory for large FLAC files.
  const audio = bytes.subarray(offset);
  const keyStream = buildKeyStream(rc4Key);
  for (let i = 0; i < audio.length; i++) {
    audio[i] ^= keyStream[i & 0xff];
  }

  const ext = sniffAudioFormat(audio) ?? metaFormat ?? 'mp3';
  const type = MIME_BY_EXT[ext] ?? '';
  return {
    audio: new Blob([audio], { type }),
    ext,
  };
}
