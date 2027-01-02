import { getGroupMeta, botIsAdmin } from '../../src/group/group.js';

export default {
  name: 'revokelink',
  command: ['revokelink', 'resetlink'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    if (!botIsAdmin(meta, ctx.sock.user?.id)) return ctx.reply('❌ Bot bukan admin grup.');

    try {
      await ctx.sock.groupRevokeInvite(meta.id);
      const code = await ctx.sock.groupInviteCode(meta.id);
      await ctx.reply(`✅ Link di-revoke.\n🔗 https://chat.whatsapp.com/${code}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};