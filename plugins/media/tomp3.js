import { getContextInfo } from '../../src/identity/identity.js';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { toAudio, mediaQueue } from '../../src/engines/index.js';

export default {
  name: 'tomp3',
  command: ['tomp3', 'toaudio', 'mp3'],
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
      const mp3 = await mediaQueue.add(() => toAudio(buf));
      await ctx.sock.sendMessage(ctx.jid, {
        audio: mp3, mimetype: 'audio/mpeg',
      }, { quoted: ctx.m });
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};