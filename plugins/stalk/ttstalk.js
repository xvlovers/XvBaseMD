import { runScraper, scraperReady } from '../../src/engines/scraper.js';

function fmtNum(n) {
  if (n == null) return '-';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function buildCaption(p) {
  const lines = [];
  const verified = p.verified ? ' ☑️' : '';
  const priv = p.privateAccount ? ' 🔒' : '';
  lines.push(`🎵 *${p.nickname || p.username}*${verified}${priv}`);
  if (p.nickname && p.nickname !== p.username) {
    lines.push(`@${p.username}`);
  }
  if (p.bio) {
    lines.push('', String(p.bio).slice(0, 300));
  }
  const s = p.stats || {};
  lines.push('');
  lines.push(`👥 ${fmtNum(s.followers)} followers`);
  lines.push(`➡️ ${fmtNum(s.following)} following`);
  lines.push(`❤️ ${fmtNum(s.likes)} likes`);
  if (Array.isArray(p.recentVideos) && p.recentVideos.length) {
    lines.push('');
    lines.push(`🎬 ${p.recentVideos.length} video terbaru`);
  }
  if (p.profileUrl) {
    lines.push('', `🔗 ${p.profileUrl}`);
  }
  return lines.join('\n');
}

export default {
  name: 'ttstalk',
  command: ['ttstalk', 'tiktok', 'tt'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const q = ctx.args.trim();
    if (!q) return ctx.reply('❌ Usage: .ttstalk <username|@user|url>');

    const res = await runScraper('ttstalk.js', [q]);
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const p = res.data?.profile;
    if (!p) return ctx.reply('❌ Data profil kosong.');

    const caption = buildCaption(p);

    if (p.avatar) {
      try {
        await ctx.sock.sendMessage(ctx.jid, {
          image: { url: p.avatar },
          caption,
        }, { quoted: ctx.m });
        return;
      } catch (err) {
        console.error('[TTSTALK] avatar send error:', err.message || err);
      }
    }

    await ctx.reply(caption);
  },
};