
import crypto from 'node:crypto';
import {
  downloadContentFromMessage,
  toBuffer,
} from '@whiskeysockets/baileys';

/**
 * Download media dari extracted view-once result.
 * @param {object} extracted - hasil extractViewOnce()
 * @returns {Promise<Buffer>}
 */
export async function downloadMedia(extracted) {
  if (!extracted?.media) {
    throw new Error('extracted.media kosong');
  }
  const stream = await downloadContentFromMessage(
    extracted.media,
    extracted.kind,
    {},
  );
  const buf = await toBuffer(stream);
  if (!buf || !buf.length) {
    throw new Error('download hasil kosong');
  }
  return buf;
}

/** SHA-256 hex dari buffer/string/base64. */
export function sha256Hex(value) {
  const buf = toBuf(value);
  if (!buf) return null;
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** SHA-1 hex. */
export function sha1Hex(value) {
  const buf = toBuf(value);
  if (!buf) return null;
  return crypto.createHash('sha1').update(buf).digest('hex');
}

function toBuf(value) {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === 'string') {
    try { return Buffer.from(value, 'base64'); } catch { return Buffer.from(value); }
  }
  if (value?.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data);
  }
  return null;
}

/** Cari fileSha256 hex dari message (unwrap view-once). */
export function findFileSha256(message) {
  if (!message || typeof message !== 'object') return null;
  const wrappers = [
    'viewOnceMessage', 'viewOnceMessageV2',
    'viewOnceMessageV2Extension', 'ephemeralMessage',
  ];
  let cur = message;
  for (let i = 0; i < 5; i++) {
    const w = wrappers.find((k) => cur[k]?.message);
    if (!w) break;
    cur = cur[w].message;
  }
  for (const f of ['imageMessage', 'videoMessage', 'audioMessage']) {
    const sha = cur[f]?.fileSha256;
    if (!sha) continue;
    if (Buffer.isBuffer(sha)) return sha.toString('hex');
    if (sha instanceof Uint8Array) return Buffer.from(sha).toString('hex');
    if (typeof sha === 'string') return sha256Hex(sha) === null ? null : Buffer.from(sha, 'base64').toString('hex');
  }
  return null;
}

/** Kirim buffer media sesuai kind ke target JID. */
export async function sendMedia(sock, targetJid, extracted, buffer, caption = '') {
  const opts = {};
  if (extracted.kind === 'image') {
    await sock.sendMessage(targetJid, { image: buffer, caption }, opts);
  } else if (extracted.kind === 'video') {
    await sock.sendMessage(targetJid, { video: buffer, caption, mimetype: extracted.mime }, opts);
  } else if (extracted.kind === 'audio') {
    await sock.sendMessage(targetJid, {
      audio: buffer, mimetype: extracted.mime, ptt: extracted.ptt,
    }, opts);
    if (caption) await sock.sendMessage(targetJid, { text: caption }, opts);
  } else if (extracted.kind === 'text') {
    await sock.sendMessage(targetJid, { text: caption }, opts);
  }
}