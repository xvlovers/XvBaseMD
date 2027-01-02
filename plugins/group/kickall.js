import { isAdmin, findParticipant } from '../../src/group/group.js';

export default {
  name: 'kickall',
  command: ['kickall'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
    if (!meta) return ctx.reply('❌ gagal ambil metadata.');
    const botP = findParticipant(meta.participants, ctx.sock.user?.id);
    if (!isAdmin(botP)) return ctx.reply('❌ bot bukan admin.');
    const botSuper = botP?.admin === 'superadmin';
    const botId = String(ctx.sock.user?.id || '').split('@')[0].split(':')[0];

    const targets = [];
    for (const p of meta.participants || []) {
      const pid = String(p.id || '').split('@')[0].split(':')[0];
      if (pid === botId) continue;
      if (p.admin === 'superadmin') continue;
      if (p.admin === 'admin' && !botSuper) continue;
      targets.push(p.id);
    }

    if (!targets.length) return ctx.reply('❌ tidak ada target.');
    await ctx.reply(`🔨 kick ${targets.length} member...`);
    const res = await ctx.sock.groupParticipantsUpdate(ctx.jid, targets, 'remove');
    const ok = (res || []).filter((r) => String(r.status) === '200').length;
    await ctx.reply(`✅ ${ok}/${targets.length} ke-kick`);
  },
};