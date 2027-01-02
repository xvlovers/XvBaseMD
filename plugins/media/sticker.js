import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { toSticker, mediaQueue } from '../../src/engines/index.js';

export default {
  name: 'sticker',
  command: ['sticker', 's', 'stiker'],
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    const qm = ci?.quotedMessage;
    const img = qm?.imageMessage;
    const vid = qm?.videoMessage;
    const media = img || vid;
    if (!media) return ctx.reply('❌ Reply gambar/video dulu.');

    const kind = img ? 'image' : 'video';
    try {
      const stream = await downloadContentFromMessage(media, kind);
      const buf = await toBuffer(stream);
      if (!buf?.length) return ctx.reply('❌ Gagal download.');
      const webp = await mediaQueue.add(() => toSticker(buf, { isVideo: kind === 'video' }));
      await ctx.sock.sendMessage(ctx.jid, { sticker: webp }, { quoted: ctx.m });
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};