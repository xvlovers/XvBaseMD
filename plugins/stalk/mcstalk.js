import { runScraper, scraperReady } from '../../src/engines/scraper.js';

function buildCaption(d) {
  const lines = [];
  lines.push(`⛏️ *${d.name}*`);
  lines.push('');
  lines.push(`🆔 \`${d.uuidFormatted || d.uuid}\``);
  lines.push(`🎨 Model: ${d.skinModel}`);
  lines.push(`🧥 Cape: ${d.hasCape ? 'ya' : 'tidak'}`);
  if (d.profileUrl) {
    lines.push('');
    lines.push(`🔗 ${d.profileUrl}`);
  }
  return lines.join('\n');
}

export default {
  name: 'mcstalk',
  command: ['mcstalk', 'mc', 'minecraft'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const q = ctx.args.trim();
    if (!q) return ctx.reply('❌ Usage: .mc <username>');

    const res = await runScraper('mcstalk.js', [q]);
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const d = res.data;
    if (!d) return ctx.reply('❌ Data kosong.');

    const caption = buildCaption(d);
    const renderUrl = d.body || d.avatar;

    if (renderUrl) {
      try {
        await ctx.sock.sendMessage(ctx.jid, {
          image: { url: renderUrl },
          caption,
        }, { quoted: ctx.m });
        return;
      } catch (err) {
        console.error('[MCSTALK] render send error:', err.message || err);
      }
    }

    await ctx.reply(caption);
  },
};