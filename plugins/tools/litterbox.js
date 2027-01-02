import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { runScraper, scraperReady, writeTemp, removeTemp } from '../../src/engines/scraper.js';

const VALID_TIMES = ['1h', '12h', '24h', '72h'];

export default {
  name: 'litterbox',
  command: ['litterbox', 'lbox'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const args = ctx.args.trim().split(/\s+/).filter(Boolean);
    const time = args.find((a) => VALID_TIMES.includes(a.toLowerCase()))?.toLowerCase() || '1h';

    const ci = getContextInfo(ctx.m);
    const qm = ci?.quotedMessage || {};
    const media = qm.imageMessage || qm.videoMessage || qm.audioMessage || qm.documentMessage;
    if (!media) {
      return ctx.reply(
        '❌ Reply media (gambar/video/audio/file) dulu.\n\n' +
        `.litterbox [${VALID_TIMES.join('|')}]\n` +
        'Default: 1h'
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

      const res = await runScraper('litterbox-upload.js', [tmp, time], { useCache: false });
      if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

      const d = res.data || {};
      const size = d.size ? `\n📦 ${(d.size / 1024 / 1024).toFixed(2)} MB` : '';
      const expires = d.time ? `\n⏱ Expired: ${d.time}` : '';
      return ctx.reply(`✅ ${d.url || JSON.stringify(d)}${size}${expires}`);
    } catch (err) {
      return ctx.reply(`❌ ${err.message || err}`);
    } finally {
      if (tmp) removeTemp(tmp);
    }
  },
};