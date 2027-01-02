import { getGroupMeta, shortUser, isAdmin } from '../../src/group/group.js';

export default {
  name: 'groupinfo',
  command: ['groupinfo', 'ginfo'],
  group: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    const members = meta.participants || [];
    const admins = members.filter(isAdmin).length;

    const created = meta.creation
      ? new Date(meta.creation * 1000).toLocaleString('id-ID')
      : '-';

    const lines = [
      `📋 *Group Info*`,
      '',
      `Nama: ${meta.subject || '-'}`,
      `ID: ${meta.id}`,
      `Owner: ${shortUser(meta.owner) || '-'}`,
      `Dibuat: ${created}`,
      `Member: ${members.length} (${admins} admin)`,
      `Announce: ${meta.announce ? 'ya' : 'tidak'}`,
      `Restrict: ${meta.restrict ? 'ya' : 'tidak'}`,
      '',
      `Deskripsi:`,
      meta.desc || '(kosong)',
    ];
    await ctx.reply(lines.join('\n'));
  },
};