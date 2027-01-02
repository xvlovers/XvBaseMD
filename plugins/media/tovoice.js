import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { toVoice, mediaQueue } from '../../src/engines/index.js';

export default {
  name: 'tovoice',
  command: ['tovoice', 'vn'],
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    const qm = ci?.quotedMessage;
    const aud = qm?.audioMessage;
    const vid = qm?.videoMessage;
    const media = aud || vid;
    if (!media) return ctx.reply('❌ Reply audio/video dulu.');

    const kind = aud ? 'audio' : 'video';
    try {
      const stream = await downloadContentFromMessage(media, kind);
      const buf = await toBuffer(stream);
      const ogg = await mediaQueue.add(() => toVoice(buf));
      await ctx.sock.sendMessage(ctx.jid, {
        audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true,
      }, { quoted: ctx.m });
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};