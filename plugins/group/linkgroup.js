import { getGroupMeta } from '../../src/group/group.js';

export default {
  name: 'linkgroup',
  command: ['linkgroup', 'linkgc'],
  group: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    try {
      const code = await ctx.sock.groupInviteCode(meta.id);
      await ctx.reply(`🔗 https://chat.whatsapp.com/${code}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};