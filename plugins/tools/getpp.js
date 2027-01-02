import { extractTargetPhone, getContextInfo, jidToPhone } from '../../src/identity/identity.js';

function targetJid(ctx) {
  const arg = ctx.args.trim();

  if (arg) {
    const phone = arg.replace(/\D/g, '');
    if (phone.length >= 8) return `${phone}@s.whatsapp.net`;
  }

  const ci = getContextInfo(ctx.m);
  if (ci?.mentionedJid?.length) return ci.mentionedJid[0];
  if (ci?.participant) return ci.participant;

  if (ctx.jid.endsWith('@g.us')) {
    return ctx.m.key?.participant || null;
  }
  return ctx.jid;
}

export default {
  name: 'getpp',
  command: ['getpp', 'pp'],
  run: async (ctx) => {
    const target = targetJid(ctx);
    if (!target) {
      return ctx.reply('reply/mention/nomor. contoh: .getpp 628xxx');
    }

    let url;
    try {
      url = await ctx.sock.profilePictureUrl(target, 'image');
    } catch (err) {
      const status = err?.output?.statusCode;
      if (status === 404) return ctx.reply('private / no pp');
      return ctx.reply(`err: ${err.message || err}`);
    }

    if (!url) return ctx.reply('private / no pp');

    try {
      await ctx.sock.sendMessage(ctx.jid, {
        image: { url },
      }, { quoted: ctx.m });
    } catch (err) {
      return ctx.reply(`err: ${err.message || err}`);
    }
  },
};