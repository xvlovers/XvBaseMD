import { runScraper, scraperReady } from '../../src/engines/scraper.js';

export default {
  name: 'ttdl',
  command: ['ttdl', 'ssstik'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada. Taruh script scraper di sana.');

    const url = ctx.args.trim();
    if (!url) return ctx.reply('❌ Usage: .ttdl <url tiktok>');

    const res = await runScraper('ssstik.js', [url], { useCache: false });
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const v = res.data?.video || {};
    const dl = v.downloads || {};
    const stats = v.stats || {};

    const info = [
      v.author ? `👤 ${v.author}${v.authorUsername ? ` (@${v.authorUsername})` : ''}` : null,
      v.caption ? `\n${String(v.caption).slice(0, 300)}` : null,
      v.duration ? `\n⏱ ${v.duration}` : null,
      [stats.likesLabel && `❤ ${stats.likesLabel}`,
       stats.commentsLabel && `💬 ${stats.commentsLabel}`,
       stats.sharesLabel && `↗ ${stats.sharesLabel}`].filter(Boolean).join(' · ') || null,
    ].filter(Boolean).join('\n');

    if (!dl.video?.url) {
      return ctx.reply(`❌ Video URL tidak tersedia.`);
    }

    try {
      await ctx.sock.sendMessage(ctx.jid, {
        video: { url: dl.video.url },
        caption: info || '🎬 TikTok',
      }, { quoted: ctx.m });
    } catch (err) {
      console.error('[TTDL] video send error:', err);
      await ctx.reply(`❌ Gagal kirim video: ${err.message}\n\nLink: ${dl.video.url}`);
    }

    if (dl.mp3?.url) {
      try {
        await ctx.sock.sendMessage(ctx.jid, {
          audio: { url: dl.mp3.url },
          mimetype: 'audio/mpeg',
        }, { quoted: ctx.m });
      } catch (err) {
        console.error('[TTDL] mp3 send error:', err);
      }
    }
  },
};