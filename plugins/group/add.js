import { getGroupMeta, botIsAdmin, shortUser, statusLabel } from '../../src/group/group.js';

export default {
  name: 'add',
  command: ['add'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    if (!botIsAdmin(meta, ctx.sock.user?.id)) return ctx.reply('❌ Bot bukan admin grup.');

    const digits = ctx.args.replace(/\D/g, '');
    if (digits.length < 8) return ctx.reply('❌ Usage: .add 62xxx');

    const jid = `${digits}@s.whatsapp.net`;
    try {
      const res = await ctx.sock.groupParticipantsUpdate(ctx.jid, [jid], 'add');
      const r = res?.[0] || {};
      if (String(r.status) === '200') return ctx.reply(`✅ Ditambahkan: ${digits}`);
      if (String(r.status) === '409') return ctx.reply(`ℹ️ ${digits} sudah di grup.`);
      await ctx.reply(`⚠️ Gagal add ${digits} — ${statusLabel(r.status)}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};