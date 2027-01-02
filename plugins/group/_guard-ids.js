import {
  getContextInfo,
  getSenderJid,
  normalizePhone,
  resolveSenderCandidates,
} from '../../src/identity/identity.js';
import { findParticipant, isAdmin, botIsAdmin } from '../../src/group/group.js';

function userOf(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function participantIds(p) {
  return [p?.id, p?.phoneNumber, p?.lid].map(userOf).filter(Boolean);
}

export async function resolveTargetIds(ctx) {
  const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
  const participants = meta?.participants || [];
  const ids = [];
  const seen = new Set();
  const push = (raw) => {
    const id = userOf(raw);
    if (!id || seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  const pushParticipant = (p, fallback) => {
    if (p) {

      push(p.phoneNumber || p.id || p.lid);
    } else if (fallback) {
      push(fallback);
    }
  };

  const arg = String(ctx.args || '').replace(/^un\b/i, '').trim();
  const phone = normalizePhone(arg);
  if (phone && phone.length >= 8) {
    pushParticipant(findParticipant(participants, phone), phone);
  }

  const ci = getContextInfo(ctx.m);
  for (const jid of ci?.mentionedJid || []) {
    pushParticipant(findParticipant(participants, jid), jid);
  }
  if (!ids.length && (ci?.participant || ci?.participantAlt)) {
    const target = ci.participantAlt || ci.participant;
    pushParticipant(findParticipant(participants, target), target);
  }
  return ids;
}

export async function isSenderInList(ctx, list) {
  if (!Array.isArray(list) || !list.length) return false;
  const wanted = new Set(list.map(userOf).filter(Boolean));
  const candidates = new Set(
    resolveSenderCandidates(ctx.m, ctx.botPhone).map(userOf).filter(Boolean),
  );
  const senderJid = getSenderJid(ctx.m);
  if (senderJid) candidates.add(userOf(senderJid));
  if ([...candidates].some((c) => wanted.has(c))) return true;

  const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
  const sender = findParticipant(meta?.participants || [], senderJid);
  return participantIds(sender).some((id) => wanted.has(id));
}

export function isSenderAdmin(meta, senderJid) {
  return isAdmin(findParticipant(meta?.participants || [], senderJid));
}

export function isBotAdmin(meta, botJid) {
  return botIsAdmin(meta, botJid);
}
