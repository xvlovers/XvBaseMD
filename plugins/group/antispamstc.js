import { guardTarget, warn, unwrap, userOf } from './_anti-common.js';
import { getSenderJid } from '../../src/identity/identity.js';

const WINDOW_MS = 10_000;
const QUIET_MS = 10_000;

const track = new Map();
const queues = new Map();

function enqueue(key, task) {
  const prev = queues.get(key) || Promise.resolve();
  const next = prev.then(task, task);
  queues.set(key, next.catch(() => {}));
  return next;
}

async function deleteKey(ctx, k) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await ctx.sock.sendMessage(ctx.jid, { delete: k });
      return true;
    } catch {
      if (attempt < 2) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  console.error(`[antispamstc] gagal hapus stiker ${k?.id}`);
  return false;
}

async function handle(ctx) {
  const cfg = ctx.db.getGuards(ctx.jid);
  if (!cfg.antispamstc) return;
  const msg = unwrap(ctx.m.message);
  if (!msg.stickerMessage) return;
  if (ctx.m.key?.fromMe || ctx.isOwnerUser) return;

  const senderJid = getSenderJid(ctx.m);
  if (!senderJid) return;
  const key = `${ctx.jid}|${userOf(senderJid)}`;
  const now = Date.now();
  let entry = track.get(key);
  if (!entry || (entry.flagged && now - entry.lastAt > QUIET_MS) ||
      (!entry.flagged && now - entry.firstAt > WINDOW_MS)) {
    entry = { keys: [], firstAt: now, lastAt: now, warned: false, flagged: false };
    track.set(key, entry);
  }
  entry.lastAt = now;
  entry.keys.push(ctx.m.key);

  const limit = cfg.spamstcLimit || 5;
  if (!entry.flagged && entry.keys.length < limit) return;

  const target = await guardTarget(ctx, 'antispamstc');
  if (!target) return;
  ctx.__handled = true;
  entry.flagged = true;
  entry.lastAt = Date.now();
  const keys = entry.keys.splice(0).filter((k) => k?.id);
  for (const k of keys) await deleteKey(ctx, k);
  if (!entry.warned) {
    entry.warned = true;
    await warn(
      ctx, target.senderJid,
      `🚫 spam stiker terdeteksi (≥${limit}), semua stiker kamu dihapus selama masih spam. Berhenti spam!`,
    );
  }
}

export default {
  name: 'antispamstc',
  command: ['antispamstc', 'antispamstiker'],
  group: true,
  admin: true,
  priority: 15,

  onMessage: async (ctx) => {
    const senderJid = getSenderJid(ctx.m);
    if (!senderJid) return;
    const key = `${ctx.jid}|${userOf(senderJid)}`;
    await enqueue(key, () => handle(ctx));
  },

  run: async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();
    const cfg = ctx.db.getGuards(ctx.jid);
    if (arg === 'on' || arg === 'off') {
      const next = arg === 'on';
      if (next === cfg.antispamstc) return ctx.reply(`antispamstc ${next ? '● on' : '○ off'}`);
      ctx.db.setGuard(ctx.jid, 'antispamstc', next);
      return ctx.reply(`🚫 *Antispam stiker*: ${next ? '● on' : '○ off'} (limit ${cfg.spamstcLimit} stiker/10 detik)`);
    }
    const num = Number(arg);
    if (Number.isInteger(num) && num >= 2 && num <= 50) {
      ctx.db.setGuard(ctx.jid, 'spamstcLimit', num);
      if (!cfg.antispamstc) ctx.db.setGuard(ctx.jid, 'antispamstc', true);
      return ctx.reply(`🚫 *Antispam stiker*: ● on, limit ${num} stiker/10 detik`);
    }
    return ctx.reply(
      `🚫 *Antispam stiker*\nStatus: ${cfg.antispamstc ? '● on' : '○ off'} · limit ${cfg.spamstcLimit} stiker/10 detik\n\n` +
      `.antispamstc on — aktifkan\n.antispamstc off — matikan\n` +
      `.antispamstc <angka> — ubah limit (2-50, default 5)\n\n` +
      `Member yang spam stiker mencapai limit: semua stikernya dihapus, ` +
      `dan selama masih lanjut spam stiker berikutnya langsung dihapus juga ` +
      `sampai berhenti 10 detik. Admin & owner bebas.`,
    );
  },
};
