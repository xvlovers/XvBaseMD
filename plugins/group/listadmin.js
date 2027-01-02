import { getGroupMeta, shortUser, isAdmin, isSuperAdmin } from '../../src/group/group.js';

export default {
  name: 'listadmin',
  command: ['listadmin', 'admins'],
  group: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    const admins = (meta.participants || []).filter(isAdmin);
    if (!admins.length) return ctx.reply('❌ Tidak ada admin.');

    const lines = [`🛡️ *Admin* (${admins.length})`, ''];
    for (const a of admins) {
      const user = shortUser(a.phoneNumber || a.id);
      const role = isSuperAdmin(a) ? '👑 superadmin' : '🛡️ admin';
      lines.push(`• ${user} — ${role}`);
    }
    await ctx.reply(lines.join('\n'));
  },
};