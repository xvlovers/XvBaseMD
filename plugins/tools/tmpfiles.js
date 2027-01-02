import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { runScraper, scraperReady, writeTemp, removeTemp } from '../../src/engines/scraper.js';

const VALID_EXPIRE = ['1', '60', '1440', '10080', '43200'];
const EXPIRE_LABEL = {
  '1': '1 menit',
  '60': '1 jam',
  '1440': '24 jam',
  '10080': '7 hari',
  '43200': '30 hari',
};

export default {
  name: 'tmpfiles',
  command: ['tmpfiles', 'tmpf'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const arg = ctx.args.trim();
    const expire = VALID_EXPIRE.includes(arg) ? arg : null;

    const ci = getContextInfo(ctx.m);
    const qm = ci?.quotedMessage || {};
    const media = qm.imageMessage || qm.videoMessage || qm.audioMessage || qm.documentMessage;
    if (!media) {
      return ctx.reply(
        '❌ Reply media (gambar/video/audio/file) dulu.\n\n' +
        `.tmpfiles [${VALID_EXPIRE.join('|')}]\n` +
        'Default: 1 menit\n' +
        'Unit: menit — 60=1j, 1440=24j, 10080=7h, 43200=30h'
      );
    }

    const kind = qm.imageMessage ? 'image'
      : qm.videoMessage ? 'video'
      : qm.audioMessage ? 'audio'
      : 'document';
    const extMap = { image: 'jpg', video: 'mp4', audio: 'mp3', document: 'bin' };

    let tmp = null;
    try {
      const stream = await downloadContentFromMessage(media, kind);
      const buf = await toBuffer(stream);
      if (!buf?.length) return ctx.reply('❌ Gagal download media.');

      const ext = media.fileName?.split('.').pop() || extMap[kind];
      tmp = writeTemp(buf, ext);

      const args = expire ? [tmp, expire] : [tmp];
      const res = await runScraper('tmpfiles-upload.js', args, { useCache: false });
      if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

      const d = res.data || {};
      const size = d.size ? `\n📦 ${(d.size / 1024 / 1024).toFixed(2)} MB` : '';
      const exp = expire ? `\n⏱ Expired: ${EXPIRE_LABEL[expire] || expire + ' menit'}` : '';

      const lines = [];
      lines.push(`✅ *Tmpfiles*`);
      if (d.url) lines.push('', `🔗 ${d.url}`);
      if (d.directUrl) lines.push(`⬇️ ${d.directUrl}`);
      if (size) lines.push(size);
      if (exp) lines.push(exp);
      return ctx.reply(lines.join('\n'));
    } catch (err) {
      return ctx.reply(`❌ ${err.message || err}`);
    } finally {
      if (tmp) removeTemp(tmp);
    }
  },
};