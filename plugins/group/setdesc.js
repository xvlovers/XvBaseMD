import { getGroupMeta, botIsAdmin } from '../../src/group/group.js';

export default {
  name: 'setdesc',
  command: ['setdesc', 'setdesk'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    if (!botIsAdmin(meta, ctx.sock.user?.id)) return ctx.reply('❌ Bot bukan admin grup.');

    const desc = ctx.args.trim();
    if (!desc) return ctx.reply('❌ Usage: .setdesc <teks>');

    try {
      await ctx.sock.groupUpdateDescription(meta.id, desc);
      await ctx.reply('✅ Deskripsi diupdate.');
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};