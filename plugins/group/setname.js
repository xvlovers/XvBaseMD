import { getGroupMeta, botIsAdmin } from '../../src/group/group.js';

export default {
  name: 'setname',
  command: ['setname', 'setgcname'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    if (!botIsAdmin(meta, ctx.sock.user?.id)) return ctx.reply('❌ Bot bukan admin grup.');

    const name = ctx.args.trim();
    if (!name) return ctx.reply('❌ Usage: .setname <nama>');

    try {
      await ctx.sock.groupUpdateSubject(meta.id, name);
      await ctx.reply(`✅ Nama grup: ${name}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};