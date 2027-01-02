import { findPluginFile, deletePlugin } from '../../src/plugin/manager.js';
import { reloadPlugins } from '../../src/plugin/loader.js';

export default {
  name: 'delplugin',
  command: ['delplugin', 'rmplugin', 'dp'],
  owner: true,
  run: async (ctx) => {
    const target = ctx.args.trim();
    if (!target) return ctx.reply('❌ Usage: .delplugin <nama>');

    const found = findPluginFile(target);
    if (!found) return ctx.reply(`❌ Plugin "${target}" tidak ditemukan.`);

    const result = deletePlugin(found);
    if (!result.ok) return ctx.reply(`❌ Gagal hapus: ${result.error}`);

    await reloadPlugins();
    await ctx.reply(`✅ Dihapus: ${found.file}`);
  },
};