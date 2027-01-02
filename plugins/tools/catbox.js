import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { runScraper, scraperReady, writeTemp, removeTemp } from '../../src/engines/scraper.js';

export default {
  name: 'catbox',
  command: ['catbox'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const arg = ctx.args.trim();

    if (/^https?:\/\//i.test(arg)) {
      const res = await runScraper('catbox-upload.js', ['url', arg], { useCache: false });
      if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);
      const url = res.data?.url || JSON.stringify(res.data);
      return ctx.reply(`✅ ${url}`);
    }

    const ci = getContextInfo(ctx.m);
    const qm = ci?.quotedMessage || {};
    const media = qm.imageMessage || qm.videoMessage || qm.audioMessage || qm.documentMessage;
    if (!media) {
      return ctx.reply(
        '❌ Reply media atau kirim URL.\n\n' +
        '.catbox (reply media)\n' +
        '.catbox <url>'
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

      const res = await runScraper('catbox-upload.js', ['file', tmp], { useCache: false });
      if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

      const url = res.data?.url || JSON.stringify(res.data);
      const size = res.data?.size;
      const sizeStr = size ? ` (${(size / 1024).toFixed(1)} KB)` : '';
      return ctx.reply(`✅ ${url}${sizeStr}`);
    } catch (err) {
      return ctx.reply(`❌ ${err.message || err}`);
    } finally {
      if (tmp) removeTemp(tmp);
    }
  },
};