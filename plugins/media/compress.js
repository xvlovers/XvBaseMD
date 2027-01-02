import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { compressImage, mediaQueue } from '../../src/engines/index.js';

export default {
  name: 'compress',
  command: ['compress', 'cimg'],
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    const img = ci?.quotedMessage?.imageMessage;
    if (!img) return ctx.reply('❌ Reply gambar dulu.');

    const q = Math.min(Math.max(Number(ctx.args) || 8, 2), 31);
    try {
      const stream = await downloadContentFromMessage(img, 'image');
      const buf = await toBuffer(stream);
      const out = await mediaQueue.add(() => compressImage(buf, q));
      await ctx.sock.sendMessage(ctx.jid, {
        image: out,
        caption: `Q${q} · ${(buf.length / 1024).toFixed(0)} KB → ${(out.length / 1024).toFixed(0)} KB`,
      }, { quoted: ctx.m });
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};