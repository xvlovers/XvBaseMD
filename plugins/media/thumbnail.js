import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { thumbnail, mediaQueue } from '../../src/engines/index.js';

export default {
  name: 'thumbnail',
  command: ['thumbnail', 'thumb'],
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    const vid = ci?.quotedMessage?.videoMessage;
    if (!vid) return ctx.reply('❌ Reply video dulu.');

    const w = Math.min(Math.max(Number(ctx.args) || 320, 100), 1280);
    try {
      const stream = await downloadContentFromMessage(vid, 'video');
      const buf = await toBuffer(stream);
      const out = await mediaQueue.add(() => thumbnail(buf, w));
      await ctx.sock.sendMessage(ctx.jid, { image: out }, { quoted: ctx.m });
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};