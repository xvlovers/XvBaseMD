import { getSenderJid } from '../../src/identity/identity.js';

const PATTERNS = {
  ch: /whatsapp\.com\/channel\/[A-Za-z0-9]+/i,
  gb: /chat\.whatsapp\.com\/[A-Za-z0-9]+/i,
  yt: /(?:youtube\.com|youtu\.be)\/\S+/i,
  tt: /(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)\/\S+/i,
  ig: /(?:instagram\.com|instagr\.am)\/\S+/i,
  fb: /(?:facebook\.com|fb\.com|fb\.me|fb\.watch)\/\S+/i,
  tw: /(?:twitter\.com|x\.com)\/\S+/i,
  rd: /(?:reddit\.com|redd\.it)\/\S+/i,
};

const CMD_MAP = {
  antilinkch: 'ch',
  antilinkgb: 'gb',
  antilinkyt: 'yt',
  antilinktt: 'tt',
  antilinkig: 'ig',
  antilinkfb: 'fb',
  antilinktw: 'tw',
  antilinkrd: 'rd',
  antilinkall: 'all',
  antilinkv2: 'v2',
};

const ORDER = ['ch', 'gb', 'yt', 'tt', 'ig', 'fb', 'tw', 'rd', 'all', 'v2'];
const LINK_TYPES = ['ch', 'gb', 'yt', 'tt', 'ig', 'fb', 'tw', 'rd', 'all'];
const ANY_LINK_RE = /https?:\/\/\S+/i;

function userOf(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function findP(participants, jid) {
  const u = userOf(jid);
  if (!u) return null;
  return participants.find((p) =>
    userOf(p.id) === u || userOf(p.phoneNumber) === u || userOf(p.lid) === u
  ) || null;
}

function isAdmin(p) {
  return p?.admin === 'admin' || p?.admin === 'superadmin';
}

async function onMessage(ctx) {
  const { sock, m, db, jid } = ctx;
  if (!jid.endsWith('@g.us') || m.key?.fromMe) return;

  const s = db.getAntilink(jid);
  if (!s) return;

  const kickMode = Boolean(s.v2);
  const hasType = LINK_TYPES.some((k) => s[k]);
  if (!hasType && !kickMode) return;

  if (!ANY_LINK_RE.test(ctx.text)) return;

  let matched = false;
  for (const [k, re] of Object.entries(PATTERNS)) {
    if (s[k] && re.test(ctx.text)) { matched = true; break; }
  }
  if (!matched && (s.all || (kickMode && !hasType))) matched = true;
  if (!matched) return;

  const meta = await sock.groupMetadata(jid).catch(() => null);
  const list = meta?.participants || [];

  if (!isAdmin(findP(list, sock.user?.id))) {
    console.log('[antilink] skip: bot bukan admin');
    return;
  }

  const senderJid = getSenderJid(m);
  if (!senderJid) return;
  const senderP = findP(list, senderJid);

  if (isAdmin(senderP)) {
    console.log('[antilink] skip: sender admin');
    return;
  }

  if (ctx.isOwnerUser) {
    console.log('[antilink] skip: sender owner');
    return;
  }

  try {
    await sock.sendMessage(jid, { delete: m.key });
    console.log('[antilink] deleted OK');
  } catch (e) {
    console.error('[antilink] delete err:', e?.message || e);
  }

  if (kickMode) {
    const target = senderP?.phoneNumber || senderP?.id || senderJid;
    console.log('[antilink] kick attempt:', {
      target,
      senderPId: senderP?.id,
      senderPPhone: senderP?.phoneNumber,
      senderPLid: senderP?.lid,
      senderJid,
    });
    try {
      const res = await sock.groupParticipantsUpdate(jid, [target], 'remove');
      console.log('[antilink] kick result:', JSON.stringify(res));
    } catch (e) {
      console.error('[antilink] kick err:', e?.message || e);
    }
  }
}

export default {
  name: 'antilink',
  command: ['antilink', ...Object.keys(CMD_MAP)],
  group: true,
  admin: true,
  onMessage,
  run: async (ctx) => {
    const jid = ctx.jid;
    if (!jid.endsWith('@g.us')) return ctx.reply('grup only');

    const s = ctx.db.getAntilink(jid) || {};

    if (ctx.command === 'antilink') {
      const lines = ['*antilink*', ''];
      for (const k of ORDER) {
        lines.push(`${k.padEnd(4, ' ')} ${s[k] ? '●' : '○'}`);
      }
      return ctx.reply(lines.join('\n'));
    }

    const type = CMD_MAP[ctx.command];
    const arg = ctx.args.trim().toLowerCase();
    const cur = Boolean(s[type]);

    if (arg !== 'on' && arg !== 'off') {
      return ctx.reply(`${type}  ${cur ? '●' : '○'} ${cur ? 'on' : 'off'}`);
    }

    const next = arg === 'on';
    if (next === cur) return ctx.reply(`${type}  ${next ? '●' : '○'} ${next ? 'on' : 'off'}`);

    ctx.db.setAntilink(jid, type, next);
    return ctx.reply(`${type}  ${next ? '●' : '○'} ${next ? 'on' : 'off'}`);
  },
};