import { getGroupMeta, shortUser } from '../../src/group/group.js';

export default {
  name: 'tagall',
  command: ['tagall', 'everyone'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    const members = meta.participants || [];
    if (!members.length) return ctx.reply('❌ Tidak ada member.');

    const text = ctx.args.trim() || '📢 Attention!';
    const mentions = members.map((p) => p.id);
    const lines = [`*${text}*`, ''];
    for (const p of members) lines.push(`@${shortUser(p.id)}`);

    await ctx.sock.sendMessage(ctx.jid, {
      text: lines.join('\n'),
      mentions,
    }, { quoted: ctx.m });
  },
};