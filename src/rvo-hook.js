import * as baileys from '@whiskeysockets/baileys';
import crypto from 'node:crypto';

const { proto, extractMessageContent, normalizeMessageContent } = baileys;

const STORE_LIMIT = 3000;
const RECENT_LIMIT = 400;

const VIEW_ONCE_KEYS = new Set([
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
]);
const CONTAINER_KEYS = new Set([
  'ephemeralMessage',
  'documentWithCaptionMessage',
  'deviceSentMessage',
  'editedMessage',
  'associatedChildMessage',
]);

if (!globalThis.__rvoMessageStore) globalThis.__rvoMessageStore = new Map();
if (!globalThis.__rvoHashStore) globalThis.__rvoHashStore = new Map();
if (!globalThis.__rvoThumbStore) globalThis.__rvoThumbStore = new Map();
if (!globalThis.__rvoRecentList) globalThis.__rvoRecentList = [];
if (!globalThis.__rvoBoundSockets) globalThis.__rvoBoundSockets = new WeakSet();

const rvoStore = globalThis.__rvoMessageStore;
const rvoHashStore = globalThis.__rvoHashStore;
const rvoThumbStore = globalThis.__rvoThumbStore;
const rvoRecentList = globalThis.__rvoRecentList;
const boundSockets = globalThis.__rvoBoundSockets;

function toBuffer(val) {
  if (!val) return undefined;
  if (Buffer.isBuffer(val)) return val;
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (typeof val === 'string') {
    try { return Buffer.from(val, 'base64'); } catch { return undefined; }
  }
  if (val?.type === 'Buffer' && Array.isArray(val.data)) {
    return Buffer.from(val.data);
  }
  if (typeof val === 'object') {
    const keys = Object.keys(val);
    if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) {
      return Buffer.from(
        keys.sort((a, b) => Number(a) - Number(b)).map((k) => Number(val[k])),
      );
    }
  }
  return undefined;
}

function hashBuffer(buf) {
  const b = toBuffer(buf);
  if (!b || !b.length) return '';
  return crypto.createHash('sha1').update(b).digest('hex');
}

function cloneProtoValue(val, depth = 0) {
  if (!val || typeof val !== 'object' || depth > 12) return val;
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (Array.isArray(val)) return val.map((v) => cloneProtoValue(v, depth + 1));
  const out = {};
  for (const k of Object.keys(val)) {
    if (k.startsWith('$') || k === '__rvoRaw') continue;
    out[k] = cloneProtoValue(val[k], depth + 1);
  }
  return out;
}

function normalizeNode(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  if (typeof normalizeMessageContent === 'function') {
    return normalizeMessageContent(raw) || raw;
  }
  return raw;
}

function unwrapViewOncePayload(rawMessage) {
  const base = rawMessage?.__rvoRaw || rawMessage;
  let cur = normalizeNode(base);
  let isViewOnce = false;
  const wrappers = [];
  for (let depth = 0; cur && typeof cur === 'object' && depth < 10; depth++) {
    const voKey = Object.keys(cur).find((k) => VIEW_ONCE_KEYS.has(k));
    if (voKey && cur[voKey]?.message) {
      isViewOnce = true;
      wrappers.push(voKey);
      cur = normalizeNode(cur[voKey].message);
      continue;
    }
    const wrapKey = Object.keys(cur).find((k) => CONTAINER_KEYS.has(k));
    if (wrapKey && cur[wrapKey]?.message) {
      cur = normalizeNode(cur[wrapKey].message);
      continue;
    }
    break;
  }
  const extracted =
    typeof extractMessageContent === 'function'
      ? extractMessageContent(cur) || cur
      : cur;
  if (!extracted || typeof extracted !== 'object') {
    return {
      content: null, type: null, body: null,
      isViewOnce, wrappers, hasKeys: false,
    };
  }
  if (typeof extracted.conversation === 'string') {
    return {
      content: extracted, type: 'conversation',
      body: extracted.conversation, isViewOnce, wrappers, hasKeys: true,
    };
  }
  const type =
    Object.keys(extracted).find(
      (k) =>
        k.endsWith('Message') &&
        k !== 'senderKeyDistributionMessage' &&
        k !== 'messageContextInfo',
    ) || null;
  const body = type ? extracted[type] : null;
  if (body && typeof body === 'object' && body.viewOnce === true) {
    isViewOnce = true;
  }
  const hasKeys = Boolean(
    body && typeof body === 'object' && body.mediaKey &&
    (body.directPath || body.url),
  );
  return { content: extracted, type, body, isViewOnce, wrappers, hasKeys };
}

function saveRawMessage(id, key, message, timestamp = 0) {
  if (!message || typeof message !== 'object') return;
  const sourceMsg = message.__rvoRaw || message;
  const probe = unwrapViewOncePayload(sourceMsg);
  if (!probe.isViewOnce && !probe.hasKeys) return;

  const cloned = cloneProtoValue(sourceMsg);
  const parsed = unwrapViewOncePayload(cloned);

  const existing = id ? rvoStore.get(id) : null;
  if (existing) {
    const existingParsed = unwrapViewOncePayload(existing.message);
    if (existingParsed.hasKeys && !parsed.hasKeys) return;
  }

  const record = {
    id: id || key?.id || null,
    key: key ? cloneProtoValue(key) : id ? { id } : null,
    message: cloned,
    parsedType: parsed.type,
    isViewOnce: parsed.isViewOnce,
    hasKeys: parsed.hasKeys,
    messageTimestamp: Number(timestamp || Math.floor(Date.now() / 1000)),
  };

  if (id) {
    rvoStore.set(id, record);
    if (rvoStore.size > STORE_LIMIT) {
      const oldest = rvoStore.keys().next().value;
      rvoStore.delete(oldest);
    }
  }

  if (parsed.hasKeys) {
    const shaBuf = toBuffer(parsed.body?.fileSha256);
    if (shaBuf?.length) {
      rvoHashStore.set(shaBuf.toString('hex'), record);
      if (rvoHashStore.size > STORE_LIMIT) {
        rvoHashStore.delete(rvoHashStore.keys().next().value);
      }
    }
    const thumbHash = hashBuffer(parsed.body?.jpegThumbnail);
    if (thumbHash) {
      rvoThumbStore.set(thumbHash, record);
      if (rvoThumbStore.size > STORE_LIMIT) {
        rvoThumbStore.delete(rvoThumbStore.keys().next().value);
      }
    }
    rvoRecentList.push(record);
    if (rvoRecentList.length > RECENT_LIMIT) rvoRecentList.shift();
  }
}

globalThis.__rvoHooks = {
  onClientPayload(message) {
    if (!message?.userAgent || message.devicePairingData) return;
    const androidPlatform = proto?.ClientPayload?.UserAgent?.Platform?.ANDROID ?? 0;
    message.userAgent.platform = androidPlatform;
    message.userAgent.osVersion = message.userAgent.osVersion || '13';
    if ('webInfo' in message) delete message.webInfo;
  },
  onProtoDecode(decoded) {
    if (!decoded || typeof decoded !== 'object') return;
    const parsed = unwrapViewOncePayload(decoded);
    if (parsed.type && (parsed.isViewOnce || parsed.hasKeys)) {
      const snap = cloneProtoValue(decoded);
      try {
        Object.defineProperty(decoded, '__rvoRaw', {
          value: snap, enumerable: false, configurable: true,
        });
      } catch {}
      if (parsed.hasKeys) saveRawMessage(null, null, snap);
    }
  },
  onUpsert(payload) {
    const messages = payload?.messages;
    if (!Array.isArray(messages)) return;
    for (const msg of messages) {
      if (msg?.message) {
        saveRawMessage(msg.key?.id, msg.key, msg.message, msg.messageTimestamp);
      }
    }
  },
  onUpdate(updates) {
    if (!Array.isArray(updates)) return;
    for (const item of updates) {
      const id = item?.key?.id;
      const updatedMsg = item?.update?.message;
      if (id && updatedMsg && typeof updatedMsg === 'object') {
        saveRawMessage(id, item.key, updatedMsg);
      }
    }
  },
};

function installGlobalPatches() {
  try {
    const CP = proto?.ClientPayload;
    if (CP && !CP.__rvoPatched && typeof CP.encode === 'function') {
      const origEncode = CP.encode;
      CP.encode = function (message, writer) {
        try { globalThis.__rvoHooks?.onClientPayload?.(message); } catch {}
        return origEncode.call(this, message, writer);
      };
      CP.__rvoPatched = true;
    }
  } catch {}

  try {
    const M = proto?.Message;
    if (M && !M.__rvoDecodePatched && typeof M.decode === 'function') {
      const origDecode = M.decode;
      M.decode = function (...args) {
        const decoded = origDecode.apply(this, args);
        try { globalThis.__rvoHooks?.onProtoDecode?.(decoded); } catch {}
        return decoded;
      };
      M.__rvoDecodePatched = true;
    }
  } catch {}
}

function attachSocketHooks(client) {
  installGlobalPatches();
  if (!client || typeof client !== 'object' || !client.ev) return;
  if (!boundSockets.has(client)) {
    boundSockets.add(client);
    const upsertHandler = (payload) =>
      globalThis.__rvoHooks?.onUpsert?.(payload);
    const updateHandler = (updates) =>
      globalThis.__rvoHooks?.onUpdate?.(updates);
    if (typeof client.ev.prependListener === 'function') {
      client.ev.prependListener('messages.upsert', upsertHandler);
      client.ev.prependListener('messages.update', updateHandler);
    } else {
      client.ev.on('messages.upsert', upsertHandler);
      client.ev.on('messages.update', updateHandler);
    }
  }
}

installGlobalPatches();
if (global.mainSock) attachSocketHooks(global.mainSock);

export function attachRvoSocket(client) {
  attachSocketHooks(client);
}

export function lookupRvoById(id) {
  if (!id) return null;
  return rvoStore.get(id) || null;
}

export function lookupRvoBySha(shaHex) {
  if (!shaHex) return null;
  return rvoHashStore.get(shaHex) || null;
}

export function lookupRvoByThumb(thumbHash) {
  if (!thumbHash) return null;
  return rvoThumbStore.get(thumbHash) || null;
}

export default { attachRvoSocket, lookupRvoById, lookupRvoBySha, lookupRvoByThumb };