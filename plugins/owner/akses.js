import { extractTargetPhone } from '../../src/identity/identity.js';

export default {
  name: 'akses',
  command: ['addakses', 'delakses', 'listakses', 'akses'],
  owner: true,
  run: async (ctx) => {
    if (ctx.command === 'listakses' || ctx.command === 'akses') {
      const list = ctx.db.data.access || [];
      if (!list.length) return ctx.reply('🔑 Belum ada member yang punya akses khusus.\nTambah: .addakses <nomor> / reply / mention');
      return ctx.reply(`🔑 *Member Akses (${list.length})*\n\n${list.map((n, i) => `${i + 1}. ${n}`).join('\n')}`);
    }
    const target = extractTargetPhone(ctx.m, ctx.args);
    if (!target) {
      return ctx.reply(`❌ Usage: .${ctx.command} <nomor> atau reply/mention membernya`);
    }
    if (ctx.command === 'addakses') {
      ctx.db.addAccess(target);
      return ctx.reply(`✅ ${target} sekarang punya akses khusus (mis. playcall di DM).`);
    }
    const removed = ctx.db.delAccess(target);
    return ctx.reply(removed
      ? `✅ Akses ${target} dicabut.`
      : `ℹ️ ${target} memang tidak punya akses khusus.`);
  },
};
