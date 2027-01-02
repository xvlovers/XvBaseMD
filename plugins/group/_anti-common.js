import { getSenderJid } from '../../src/identity/identity.js';
import { findParticipant, isAdmin, botIsAdmin } from '../../src/group/group.js';

export function userOf(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

export function unwrap(message) {
  let msg = message || {};
  for (let i = 0; i < 5; i++) {
    const inner =
      msg.ephemeralMessage?.message ||
      msg.viewOnceMessage?.message ||
      msg.viewOnceMessageV2?.message ||
      msg.viewOnceMessageV2Extension?.message ||
      msg.documentWithCaptionMessage?.message;
    if (!inner) break;
    msg = inner;
  }
  return msg;
}

export function allContextInfos(message) {
  const out = [];
  const seen = new Set();
  const walk = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 6 || seen.has(obj)) return;
    seen.add(obj);
    if (obj.contextInfo) out.push(obj.contextInfo);
    for (const v of Object.values(obj)) walk(v, depth + 1);
  };
  walk(message, 0);
  return out;
}

export async function guardTarget(ctx, tag) {
  const { sock, m, jid } = ctx;
  if (!jid.endsWith('@g.us') || m.key?.fromMe || ctx.isOwnerUser) return null;
  const meta = await sock.groupMetadata(jid).catch(() => null);
  if (!botIsAdmin(meta, sock.user?.id)) {
    console.log(`[${tag}] skip: bot bukan admin`);
    return null;
  }
  const senderJid = getSenderJid(m);
  if (!senderJid) return null;
  if (isAdmin(findParticipant(meta?.participants || [], senderJid))) return null;
  return { meta, senderJid };
}

export async function deleteMsg(ctx) {
  try {
    await ctx.sock.sendMessage(ctx.jid, { delete: ctx.m.key });
    return true;
  } catch (err) {
    console.error('[anti] gagal hapus pesan:', err?.message || err);
    return false;
  }
}

export async function warn(ctx, senderJid, text) {
  const mention = senderJid.includes('@lid')
    ? (ctx.m.key?.participantAlt || senderJid)
    : senderJid;
  try {
    await ctx.sock.sendMessage(ctx.jid, {
      text: `@${userOf(mention)} ${text}`,
      mentions: [mention],
    });
  } catch {}
}

export function toggleRun(key, label, desc) {
  return async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();
    const cur = ctx.db.getGuards(ctx.jid)[key];
    if (arg !== 'on' && arg !== 'off') {
      return ctx.reply(
        `${label}\nStatus: ${cur ? '● on' : '○ off'}\n\n` +
        `.${key} on — aktifkan\n.${key} off — matikan\n\n${desc}`,
      );
    }
    const next = arg === 'on';
    if (next === cur) return ctx.reply(`${key} ${next ? '● on' : '○ off'}`);
    ctx.db.setGuard(ctx.jid, key, next);
    return ctx.reply(`${label}: ${next ? '● on' : '○ off'}`);
  };
}
