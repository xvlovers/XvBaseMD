import { isAdmin, findParticipant } from '../../src/group/group.js';

export default {
  name: 'openclose',
  command: ['open', 'close'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
    if (!meta) return ctx.reply('❌ gagal ambil metadata.');
    const botP = findParticipant(meta.participants, ctx.sock.user?.id);
    if (!isAdmin(botP)) return ctx.reply('❌ bot bukan admin.');

    const closing = ctx.command === 'close';
    const setting = closing ? 'announcement' : 'not_announcement';
    await ctx.sock.groupSettingUpdate(ctx.jid, setting);
    await ctx.reply(closing ? '🔒 grup ditutup' : '🔓 grup dibuka');
  },
};