import crypto from 'node:crypto';
import { sendSprText, deleteSprMessage } from '../../src/engines/spr.js';
import { getSenderJid, resolveSenderCandidates } from '../../src/identity/identity.js';
import { findParticipant, isAdmin, botIsAdmin } from '../../src/group/group.js';

const TIMEOUT_MS = 30_000;
const AFTER_READ_S = 20;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const pending = new Map();

function userOf(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function makeCode() {
  let code = '';
  for (let i = 0; i < 5; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  return code;
}

function participantIds(p) {
  if (typeof p === 'string') return [p];
  return [p?.id, p?.phoneNumber, p?.lid].filter(Boolean);
}

function findPending(groupJid, candidateIds) {
  for (const [key, entry] of pending) {
    if (entry.groupJid !== groupJid) continue;
    if (candidateIds.some((id) => entry.ids.has(id))) return [key, entry];
  }
  return [null, null];
}

async function finish(sock, key, entry) {
  clearTimeout(entry.timer);
  pending.delete(key);
  await deleteSprMessage(sock, entry.groupJid, entry.messageId);
}

async function startChallenge({ sock, db, groupJid, participant }) {
  const ids = participantIds(participant);
  const targetJid = ids[0];
  if (!targetJid) return;

  const meta = await sock.groupMetadata(groupJid).catch(() => null);
  if (!botIsAdmin(meta, sock.user?.id)) {
    console.log('[verify] skip: bot bukan admin');
    return;
  }
  const member = findParticipant(meta?.participants || [], targetJid);
  if (isAdmin(member)) return;

  const allIds = new Set(ids.map(userOf).filter(Boolean));
  for (const jid of [member?.id, member?.phoneNumber, member?.lid]) {
    if (jid) allIds.add(userOf(jid));
  }

  const [oldKey, oldEntry] = findPending(groupJid, [...allIds]);
  if (oldEntry) await finish(sock, oldKey, oldEntry);

  const code = makeCode();
  const mention = member?.phoneNumber || targetJid;
  const text =
    `👋 Halo @${userOf(mention)}, selamat datang!\n\n` +
    `🔐 *Verifikasi member*\n` +
    `Ketik kode ini di grup dalam *30 detik*:\n\n` +
    `*${code}*\n\n` +
    `Tidak dijawab / salah terus = otomatis dikeluarkan. ` +
    `Pesan ini hanya bisa kamu lihat.`;

  let messageId;
  try {
    messageId = await sendSprText(sock, groupJid, ids, text, {
      mentions: [mention],
      afterReadDuration: AFTER_READ_S,
    });
  } catch (err) {
    console.error('[verify] gagal kirim SPR:', err?.message || err);
    return;
  }

  const key = `${groupJid}|${userOf(targetJid)}`;
  const entry = {
    groupJid,
    ids: allIds,
    targetJid,
    code,
    messageId,
    attempts: 0,
    timer: null,
  };
  entry.timer = setTimeout(async () => {
    if (!pending.has(key)) return;
    pending.delete(key);
    console.log(`[verify] timeout, kick ${userOf(targetJid)} dari grup`);
    await deleteSprMessage(sock, groupJid, messageId);
    try {
      await sock.groupParticipantsUpdate(groupJid, [targetJid], 'remove');
    } catch (err) {
      console.error('[verify] gagal kick:', err?.message || err);
    }
  }, TIMEOUT_MS);
  entry.timer.unref?.();
  pending.set(key, entry);
}

export default {
  name: 'verify',
  command: ['verify', 'verif'],
  group: true,
  admin: true,
  priority: 20,

  onParticipantsUpdate: async ({ sock, db, update }) => {
    const { id: groupJid, participants, action } = update || {};
    if (!groupJid?.endsWith('@g.us') || action !== 'add') return;
    if (!db.getVerify(groupJid).enabled) return;
    for (const participant of participants || []) {
      await startChallenge({ sock, db, groupJid, participant });
    }
  },

  onMessage: async (ctx) => {
    if (!ctx.jid.endsWith('@g.us') || ctx.m.key?.fromMe) return;
    const candidates = new Set(
      resolveSenderCandidates(ctx.m, ctx.botPhone).map(userOf).filter(Boolean),
    );
    const senderJid = getSenderJid(ctx.m);
    if (senderJid) candidates.add(userOf(senderJid));
    const [key, entry] = findPending(ctx.jid, [...candidates]);
    if (!entry) return;

    const answer = String(ctx.text || '').trim().toUpperCase();
    if (answer === entry.code) {
      await finish(ctx.sock, key, entry);
      ctx.__handled = true;
      try {
        await sendSprText(
          ctx.sock, ctx.jid, [entry.targetJid],
          '✅ Verifikasi berhasil, selamat bergabung!',
          { afterReadDuration: AFTER_READ_S },
        );
      } catch {}
      console.log(`[verify] ${userOf(entry.targetJid)} lolos verifikasi`);
      return;
    }

    entry.attempts++;
    ctx.__handled = true;
    try {
      await sendSprText(
        ctx.sock, ctx.jid, [entry.targetJid],
        `❌ Kode salah. Ketik persis: *${entry.code}* sebelum waktu habis!`,
        { afterReadDuration: AFTER_READ_S },
      );
    } catch {}
  },

  run: async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();
    const cur = ctx.db.getVerify(ctx.jid).enabled;
    if (arg !== 'on' && arg !== 'off') {
      return ctx.reply(
        `🔐 *Verifikasi member (SPR)*\nStatus: ${cur ? '● on' : '○ off'}\n\n` +
        `.verify on — aktifkan\n.verify off — matikan\n\n` +
        `Member baru dapat pesan SPR berisi kode, harus jawab dalam 30 detik atau auto kick.`,
      );
    }
    const next = arg === 'on';
    if (next === cur) return ctx.reply(`verify ${next ? '● on' : '○ off'}`);
    ctx.db.setVerifyEnabled(ctx.jid, next);
    return ctx.reply(`🔐 Verifikasi member: ${next ? '● on' : '○ off'}`);
  },
};
