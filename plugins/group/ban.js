export default {
  name: 'ban',
  command: ['ban', 'unban'],
  owner: true,
  group: true,
  run: async (ctx) => {
    if (ctx.command === 'ban') {
      ctx.db.setGroupBanned(ctx.jid, true);
      return ctx.reply('🚫 Grup ini di-ban. Bot tidak akan merespon siapa pun di grup ini kecuali owner. Ketik .unban untuk membuka.');
    }
    ctx.db.setGroupBanned(ctx.jid, false);
    return ctx.reply('✅ Ban grup dibuka. Bot kembali merespon normal di grup ini.');
  },
};
