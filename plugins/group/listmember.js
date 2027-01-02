import { getGroupMeta, shortUser, isAdmin, isSuperAdmin } from '../../src/group/group.js';

export default {
  name: 'listmember',
  command: ['listmember', 'members'],
  group: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    const members = meta.participants || [];
    if (!members.length) return ctx.reply('❌ Kosong.');

    const lines = [`👥 *Member* (${members.length})`, ''];
    for (const p of members) {
      const user = shortUser(p.phoneNumber || p.id);
      const flag = isSuperAdmin(p) ? '👑' : isAdmin(p) ? '🛡️' : '👤';
      lines.push(`${flag} ${user}`);
    }
    await ctx.reply(lines.join('\n'));
  },
};