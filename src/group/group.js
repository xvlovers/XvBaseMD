import { getContextInfo } from '../identity/identity.js';

export function isAdmin(p) {
  return p?.admin === 'admin' || p?.admin === 'superadmin';
}

export function isSuperAdmin(p) {
  return p?.admin === 'superadmin';
}

export async function getGroupMeta(sock, jid) {
  return sock.groupMetadata(jid);
}

function normUser(jid) {
  if (!jid) return '';
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
}

export function findParticipant(participants, jid) {
  if (!jid || !Array.isArray(participants)) return null;
  const u = normUser(jid);
  if (!u) return null;
  return participants.find((p) =>
    normUser(p.id) === u ||
    normUser(p.phoneNumber) === u ||
    normUser(p.lid) === u,
  ) || null;
}

export function botParticipant(meta, botJid) {
  return findParticipant(meta?.participants || [], botJid);
}

export function botIsAdmin(meta, botJid) {
  return isAdmin(botParticipant(meta, botJid));
}

export function resolveTargets(msg, participants, args) {
  const targets = [];
  const seen = new Set();
  const push = (participant, fallbackJid) => {
    const id = participant?.id || fallbackJid;
    if (!id) return;
    if (seen.has(id)) return;
    seen.add(id);
    targets.push({ jid: id, participant });
  };

  const argClean = String(args || '').trim();
  if (argClean) {
    const found = findParticipant(participants, argClean);
    if (found) {
      push(found);
    } else {
      const digits = argClean.replace(/\D/g, '');
      if (digits.length >= 8) {
        push(null, `${digits}@s.whatsapp.net`);
      }
    }
  }

  const ci = getContextInfo(msg);
  for (const m of ci?.mentionedJid || []) {
    push(findParticipant(participants, m), m);
  }

  if (!targets.length && ci?.participant) {
    push(findParticipant(participants, ci.participant), ci.participant);
  }

  return targets;
}

export function shortUser(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

export function statusOk(s) {
  return String(s) === '200' || s === 200;
}

export function statusLabel(s) {
  switch (String(s)) {
    case '200': return 'ok';
    case '400': return 'bad request';
    case '403': return 'ditolak/privacy';
    case '404': return 'tidak ditemukan';
    case '408': return 'timeout';
    case '409': return 'sudah di grup';
    default: return `status ${s}`;
  }
}