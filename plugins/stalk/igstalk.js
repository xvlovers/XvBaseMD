import { runScraper, scraperReady } from '../../src/engines/scraper.js';

function formatNumber(n) {
  if (n == null) return '-';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function buildCaption(profile) {
  const lines = [];
  const verified = profile.isVerified ? ' ☑️' : '';
  const priv = profile.isPrivate ? ' 🔒' : '';
  lines.push(`📸 *${profile.username}*${verified}${priv}`);
  if (profile.fullName) lines.push(`_${profile.fullName}_`);
  if (profile.biography) lines.push('', profile.biography);

  const s = profile.stats || {};
  lines.push('');
  lines.push(`👥 ${formatNumber(s.followers)} followers`);
  lines.push(`👤 ${formatNumber(s.following)} following`);
  lines.push(`📷 ${s.postsLabel || formatNumber(s.posts)} posts`);

  if (profile.profileUrl) {
    lines.push('');
    lines.push(`🔗 ${profile.profileUrl}`);
  }
  return lines.join('\n');
}

async function sendProfilePic(ctx, profile) {
  const url = profile.profilePicUrl;
  if (!url) return false;
  try {
    await ctx.sock.sendMessage(ctx.jid, {
      image: { url },
      caption: buildCaption(profile),
    }, { quoted: ctx.m });
    return true;
  } catch (err) {
    console.error('[IGSTALK] pp send error:', err.message || err);
    return false;
  }
}

export default {
  name: 'igstalk',
  command: ['igstalk', 'ig', 'instagram'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const q = ctx.args.trim();
    if (!q) return ctx.reply('❌ Usage: .igstalk <username|@username|url>');

    const res = await runScraper('igstalk.js', [q]);
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const profile = res.data?.profile;
    if (!profile) return ctx.reply('❌ Data profil kosong.');

    const sent = await sendProfilePic(ctx, profile);
    if (!sent) {
      await ctx.reply(buildCaption(profile));
    }
  },
};