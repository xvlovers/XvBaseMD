export default {
  name: 'disappear',
  command: ['disappear', 'ephemeral'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();
    const allowed = { off: 0, '60': 60, '300': 300, '3600': 3600, '43200': 43200, '86400': 86400, '604800': 604800, '7776000': 7776000 };
    if (!(arg in allowed)) return ctx.reply('❌ Usage:.disappear 60|300|3600|86400|604800|off');
    await ctx.sock.sendMessage(ctx.jid, { disappearingMessagesInChat: allowed[arg] });
    return ctx.reply(allowed[arg] ? `✅ Pesan hilang otomatis: ${allowed[arg]} detik.` : '✅ Pesan hilang otomatis: OFF.');
  },
};
