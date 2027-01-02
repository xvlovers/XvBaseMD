import { getSenderJid } from '../../src/identity/identity.js';

export default {
  name: 'creategb',
  command: ['creategb', 'newgb'],
  owner: true,
  run: async (ctx) => {
    const name = ctx.args.trim();
    if (!name) return ctx.reply('❌ .creategb <nama>');
    const senderJid = getSenderJid(ctx.m);
    if (!senderJid) return ctx.reply('❌ sender tidak terdeteksi.');

    const res = await ctx.sock.groupCreate(name, [senderJid]).catch((e) => {
      return { __error: e.message || String(e) };
    });
    if (res?.__error) return ctx.reply(`❌ ${res.__error}`);
    await ctx.reply(`✅ grup dibuat\n${res.subject}\n${res.id}`);
  },
};