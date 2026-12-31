import { findPluginFile, readPluginFile } from '../../src/plugin-manager.js';

export default {
  name: 'getplugin',
  command: ['getplugin', 'gp'],
  owner: true,
  run: async (ctx) => {
    const target = ctx.args.trim();
    if (!target) return ctx.reply('❌ Usage: .getplugin <nama>');

    const found = findPluginFile(target);
    if (!found) return ctx.reply(`❌ Plugin "${target}" tidak ditemukan.`);

    const code = readPluginFile(found);
    const lines = code.split('\n').length;

    await ctx.sock.sendMessage(ctx.jid, {
      document: Buffer.from(code, 'utf8'),
      fileName: `${found.name}.js`,
      mimetype: 'application/javascript',
    }, { quoted: ctx.m });

    await ctx.reply(`📄 ${found.file}\nCategory: ${found.category}\nLines: ${lines} · Bytes: ${code.length}`);
  },
};