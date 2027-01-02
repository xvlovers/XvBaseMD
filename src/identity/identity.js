export function normalizePhone(value) {
  if (value == null) return null;
  const digits = String(value).split(':')[0].replace(/\D/g, '');
  return digits || null;
}

export function isValidPhone(value) {
  const phone = normalizePhone(value);
  return !!phone && /^[1-9]\d{7,14}$/.test(phone);
}

export function jidToPhone(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const [user, server] = jid.split('@');
  if (server !== 's.whatsapp.net' && server !== 'c.us') return null;
  const phone = normalizePhone(user);
  return isValidPhone(phone) ? phone : null;
}

export function resolveSenderCandidates(msg, botPhone) {
  const key = msg?.key || {};
  const set = new Set();
  const add = (jid) => {
    const p = jidToPhone(jid);
    if (p) set.add(p);
  };
  if (key.fromMe) {
    if (botPhone) set.add(normalizePhone(botPhone));
    return [...set].filter(Boolean);
  }
  const rj = key.remoteJid || '';
  if (rj.endsWith('@g.us')) {
    add(key.participant);
    add(key.participantAlt);
  } else {
    add(key.remoteJid);
    add(key.remoteJidAlt);
    add(key.participant);
    add(key.participantAlt);
  }
  return [...set];
}

export function isOwner(candidatesOrObj, opts = {}) {
  let candidates;
  let rest;

  if (Array.isArray(candidatesOrObj)) {
    candidates = candidatesOrObj;
    rest = opts;
  } else if (candidatesOrObj && typeof candidatesOrObj === 'object') {
    candidates = candidatesOrObj.candidates || [];
    rest = candidatesOrObj;
  } else {
    candidates = [];
    rest = opts;
  }

  const { botPhone, envOwners = [], dbOwners = [] } = rest;
  const owners = new Set(
    [botPhone, ...envOwners, ...dbOwners].map(normalizePhone).filter(Boolean),
  );
  return candidates.some((c) => owners.has(normalizePhone(c)));
}

export function getContextInfo(msg) {
  const m = msg?.message || {};
  return (
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.audioMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    null
  );
}

export function extractTargetPhone(msg, argText = '') {
  const fromArg = normalizePhone(argText);
  if (isValidPhone(fromArg)) return fromArg;
  const ci = getContextInfo(msg);
  for (const jid of ci?.mentionedJid || []) {
    const p = jidToPhone(jid);
    if (p) return p;
  }
  return jidToPhone(ci?.participant) || jidToPhone(ci?.participantAlt) || null;
}

export function getSenderJid(msg) {
  const key = msg?.key || {};
  const rj = key.remoteJid || '';
  if (key.fromMe) return msg?.key?.participant || rj;
  if (rj.endsWith('@g.us')) {
    return key.participant || key.participantAlt || null;
  }
  return key.remoteJid || null;
}

export async function checkGroupAdmin(sock, msg) {
  const jid = msg?.key?.remoteJid || '';
  if (!jid.endsWith('@g.us')) {
    return { isAdmin: false, isSuperAdmin: false, isBotAdmin: false };
  }
  let meta;
  try {
    meta = await sock.groupMetadata(jid);
  } catch {
    return { isAdmin: false, isSuperAdmin: false, isBotAdmin: false };
  }
  const participants = meta?.participants || [];
  const senderJid = getSenderJid(msg);
  const botJid = sock.user?.id;

  const find = (target) => {
    if (!target) return null;
    const user = String(target).split('@')[0].split(':')[0].replace(/\D/g, '');
    return participants.find((p) => {
      const pid = String(p.id || '').split('@')[0].split(':')[0].replace(/\D/g, '');
      const pn = String(p.phoneNumber || '').split('@')[0].split(':')[0].replace(/\D/g, '');
      const lid = String(p.lid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
      return pid === user || (pn && pn === user) || (lid && lid === user);
    }) || null;
  };

  const sender = find(senderJid);
  const bot = find(botJid);
  const admin = sender?.admin === 'admin' || sender?.admin === 'superadmin';
  const superAdmin = sender?.admin === 'superadmin';
  const botAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin';

  return { isAdmin: admin, isSuperAdmin: superAdmin, isBotAdmin: botAdmin };
}