export default {
  name: 'autodisapper',
  command: ['autodisapper', 'autodisappear', 'adt'],
  owner: true,
  run: async (ctx) => {
    const raw = ctx.args.trim().toLowerCase();

    if (!raw) {
      return ctx.reply(
        `⏱ *Auto-Disappear*\n\n` +
        `Status: ${ctx.db.autoDisappear ? '🟢 ON' : '⚪ OFF'}\n` +
        `Durasi: ${ctx.db.autoDisappearDuration}s\n\n` +
        `Usage:\n` +
        `.autodisapper on\n` +
        `.autodisapper off\n` +
        `.autodisapper set <detik>`
      );
    }

    if (raw === 'on') {
      const changed = ctx.db.setAutoDisappear(true);
      if (!changed) return ctx.reply('ℹ️ Auto-disappear sudah ON.');
      return ctx.reply(
        `✅ Auto-disappear ON.\n` +
        `Pesan bot akan hilang ${ctx.db.autoDisappearDuration}s setelah dibaca.`
      );
    }

    if (raw === 'off') {
      const changed = ctx.db.setAutoDisappear(false);
      if (!changed) return ctx.reply('ℹ️ Auto-disappear sudah OFF.');
      return ctx.reply('✅ Auto-disappear OFF. Pesan bot kembali normal.');
    }

    const setMatch = raw.match(/^set\s+(\d+)$/);
    if (setMatch) {
      const seconds = Number(setMatch[1]);
      if (seconds < 1 || seconds > 3600) {
        return ctx.reply('❌ Durasi harus 1-3600 detik.');
      }
      ctx.db.setAutoDisappearDuration(seconds);
      return ctx.reply(`✅ Durasi auto-disappear: ${ctx.db.autoDisappearDuration}s.`);
    }

    return ctx.reply('❌ Usage: .autodisapper on/off atau .autodisapper set <detik>');
  },
};