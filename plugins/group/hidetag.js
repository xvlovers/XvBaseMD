import { getGroupMeta } from '../../src/group/group.js';

export default {
  name: 'hidetag',
  command: ['hidetag', 'ht'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const text = ctx.args.trim();
    if (!text) return ctx.reply('❌ Usage: .hidetag <teks>');
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    const members = meta.participants || [];
    if (!members.length) return ctx.reply('❌ Tidak ada member.');
    await ctx.sock.sendMessage(ctx.jid, {
      text,
      mentions: members.map((p) => p.id),
    }, { quoted: ctx.m });
  },
};
