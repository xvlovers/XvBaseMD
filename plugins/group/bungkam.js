import { resolveTargetIds, isSenderInList, isSenderAdmin, isBotAdmin } from './_guard-ids.js';
import { getSenderJid } from '../../src/identity/identity.js';
import { editAsBot } from '../../src/group/group-tricks.js';

const BUNGKAM_TEXT = 'Saya di bungkam di grub ini, pesan ini auto di edit';

export default {
  name: 'bungkam',
  command: ['bungkam', 'unbungkam'],
  group: true,
  admin: true,
  priority: 10,
  onMessage: async (ctx) => {
    const users = ctx.db.getBungkam(ctx.jid);
    if (!users.length) return;

    console.log('[bungkam] check users:', users.length);

    const matched = await isSenderInList(ctx, users);
    if (!matched) {
      console.log('[bungkam] sender not in list:', getSenderJid(ctx.m));
      return;
    }
    console.log('[bungkam] sender matched');

    if (ctx.isOwnerUser) {
      console.log('[bungkam] skip: sender owner');
      return;
    }

    const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
    if (!isBotAdmin(meta, ctx.sock.user?.id)) {
      console.log('[bungkam] skip: bot bukan admin');
      return;
    }
    if (isSenderAdmin(meta, getSenderJid(ctx.m))) {
      console.log('[bungkam] skip: sender admin');
      return;
    }

    await editAsBot(ctx.sock, ctx.jid, ctx.m.key.id, BUNGKAM_TEXT);
    ctx.__handled = true;
  },
  run: async (ctx) => {
    const ids = await resolveTargetIds(ctx);
    if (!ids.length) {
      return ctx.reply(`❌ reply/mention/nomor. contoh: .${ctx.command} 628xxx`);
    }

    const un = ctx.command === 'unbungkam' || /^un\b/i.test(ctx.args.trim());
    if (un) {
      for (const id of ids) ctx.db.removeBungkamUser(ctx.jid, id);
      return ctx.reply(`- ${ids.join(', ')}`);
    }

    for (const id of ids) ctx.db.addBungkamUser(ctx.jid, id);
    return ctx.reply(`+ ${ids.join(', ')}`);
  },
};