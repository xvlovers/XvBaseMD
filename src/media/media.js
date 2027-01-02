const MEDIA_FIELDS = [
  ['imageMessage', 'image', 'image/'],
  ['videoMessage', 'video', 'video/'],
  ['audioMessage', 'audio', 'audio/'],
];

const WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'ephemeralMessage',
];

export function toByteLength(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === 'object' && 'low' in value) {
    return value.high * 2 ** 32 + (value.low >>> 0);
  }
  if (typeof value?.toNumber === 'function') return value.toNumber();
  return null;
}

export function extractViewOnce(quotedMessage, maxBytes) {
  if (!quotedMessage || typeof quotedMessage !== 'object') {
    return { ok: false, code: 'no-quote', message: 'Reply view-once-nya dulu.' };
  }
  let inner = quotedMessage;
  let wrapped = false;
  for (let depth = 0; depth < 5; depth++) {
    const w = WRAPPERS.find((k) => inner[k]?.message);
    if (!w) break;
    if (w !== 'ephemeralMessage') wrapped = true;
    inner = inner[w].message;
  }
  for (const [field, kind, mimePrefix] of MEDIA_FIELDS) {
    const media = inner[field];
    if (!media) continue;
    if (!wrapped && media.viewOnce !== true) {
      return { ok: false, code: 'not-view-once', message: 'Itu bukan view-once.' };
    }
    const mime = String(media.mimetype || '');
    if (!mime.startsWith(mimePrefix)) {
      return { ok: false, code: 'bad-mime', message: `Tipe tidak dikenal: ${mime}` };
    }
    const sizeBytes = toByteLength(media.fileLength);
    if (sizeBytes != null && maxBytes && sizeBytes > maxBytes) {
      const mb = (sizeBytes / 1024 / 1024).toFixed(1);
      return { ok: false, code: 'too-large', message: `Media ${mb} MB, batas ${maxBytes / 1024 / 1024} MB.` };
    }
    if (!media.mediaKey || (!media.url && !media.directPath)) {
      return { ok: false, code: 'no-media-data', message: 'Data media kosong. Minta kirim ulang.' };
    }
    return {
      ok: true, kind, media, mime, sizeBytes,
      caption: media.caption || '',
      ptt: media.ptt === true,
    };
  }
  let textContent = null;
  if (typeof inner.conversation === 'string') textContent = inner.conversation;
  else if (inner.extendedTextMessage?.text) textContent = inner.extendedTextMessage.text;
  if (textContent !== null) {
    if (!wrapped) {
      return { ok: false, code: 'not-view-once', message: 'Itu bukan view-once.' };
    }
    return { ok: true, kind: 'text', media: null, mime: 'text/plain',
             sizeBytes: textContent.length, caption: textContent, ptt: false };
  }
  return { ok: false, code: 'not-media', message: 'Bukan view-once.' };
}