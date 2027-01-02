import { getPlugins } from '../../src/plugin/loader.js';

export default {
  name: 'listplugin',
  command: ['listplugin', 'lp'],
  run: async (ctx) => {
    const plugins = getPlugins();
    if (!plugins.list.length) return ctx.reply('❌ Tidak ada plugin.');

    const byCat = new Map();
    for (const p of plugins.list) {
      if (!byCat.has(p.category)) byCat.set(p.category, []);
      byCat.get(p.category).push(p);
    }

    const lines = [`📦 *Plugins* (${plugins.list.length})`, ''];
    for (const [cat, items] of [...byCat.entries()].sort()) {
      lines.push(`*${cat}* (${items.length})`);
      for (const p of items) {
        const cmds = p.command.length ? p.command.map((c) => `•${c}`).join(' ') : '(no-cmd)';
        const flags = [];
        if (p.owner) flags.push('owner');
        if (p.admin) flags.push('admin');
        if (p.group) flags.push('grup');
        const flagStr = flags.length ? ` [${flags.join(', ')}]` : '';
        lines.push(`  ${p.name} — ${cmds}${flagStr}`);
      }
      lines.push('');
    }

    await ctx.reply(lines.join('\n'));
  },
};