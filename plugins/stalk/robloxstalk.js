import { runScraper, scraperReady } from '../../src/engines/scraper.js';

function fmtNum(n) {
  if (n == null) return '-';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function buildCaption(p) {
  const lines = [];
  const badge = p.hasVerifiedBadge ? ' ☑️' : '';
  const ban = p.isBanned ? ' 🚫' : '';
  lines.push(`🎮 *${p.displayName || p.username}*${badge}${ban}`);
  if (p.displayName && p.displayName !== p.username) {
    lines.push(`@${p.username}`);
  }
  lines.push(`🆔 ${p.id}`);
  if (p.description) {
    lines.push('', String(p.description).slice(0, 300));
  }
  lines.push('');
  const s = p.stats || {};
  lines.push(`👥 ${fmtNum(s.friends)} friends`);
  lines.push(`➡️ ${fmtNum(s.followings)} following`);
  lines.push(`⬅️ ${fmtNum(s.followers)} followers`);
  if (p.created) {
    const d = new Date(p.created);
    lines.push(`📅 ${d.toLocaleDateString('id-ID')}`);
  }
  if (Array.isArray(p.groups) && p.groups.length) {
    lines.push('');
    lines.push(`🏰 ${p.groups.length} grup:`);
    for (const g of p.groups.slice(0, 5)) {
      lines.push(`  • ${g.name} — ${g.role}`);
    }
    if (p.groups.length > 5) lines.push(`  ... +${p.groups.length - 5} lainnya`);
  }
  if (p.profileUrl) {
    lines.push('', `🔗 ${p.profileUrl}`);
  }
  return lines.join('\n');
}

export default {
  name: 'robloxstalk',
  command: ['robloxstalk', 'roblox', 'rb'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const q = ctx.args.trim();
    if (!q) return ctx.reply('❌ Usage: .rb <username|@user|profile-url>');

    const res = await runScraper('robloxstalk.js', [q]);
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const p = res.data?.profile;
    if (!p) return ctx.reply('❌ Data profil kosong.');

    const caption = buildCaption(p);
    const imgUrl = p.avatar?.fullBody?.url || p.avatar?.headshot?.url;

    if (imgUrl) {
      try {
        await ctx.sock.sendMessage(ctx.jid, {
          image: { url: imgUrl },
          caption,
        }, { quoted: ctx.m });
        return;
      } catch (err) {
        console.error('[RBSTALK] avatar send error:', err.message || err);
      }
    }

    await ctx.reply(caption);
  },
};