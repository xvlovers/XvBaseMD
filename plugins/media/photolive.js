import { prepareWAMessageMedia, generateWAMessageFromContent, downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { getContextInfo } from '../../src/identity/identity.js';

export default {
  name: 'photolive',
  command: ['photolive', 'livephoto'],
  run: async (ctx) => {
    const qm = getContextInfo(ctx.m)?.quotedMessage;
    const videoMsg = qm?.videoMessage;
    if (!videoMsg) return ctx.reply('❌ Reply video pendek dulu buat jadi live photo.');
    const stream = await downloadContentFromMessage(videoMsg, 'video');
    const videoBuf = await toBuffer(stream);
    const thumb = videoMsg.jpegThumbnail ? Buffer.from(videoMsg.jpegThumbnail) : null;
    if (!thumb) return ctx.reply('❌ Video tidak punya thumbnail.');
    const image = await prepareWAMessageMedia({ image: thumb }, { upload: ctx.sock.waUploadToServer });
    const video = await prepareWAMessageMedia({ video: videoBuf }, { upload: ctx.sock.waUploadToServer });
    const msg = generateWAMessageFromContent(ctx.jid, {
      imageMessage: { ...image.imageMessage, contextInfo: { pairedMediaType: 5, statusSourceType: 0 } },
    }, {});
    await ctx.sock.relayMessage(ctx.jid, msg.message, { messageId: msg.key.id });
    return ctx.sock.relayMessage(ctx.jid, {
      videoMessage: { ...video.videoMessage, contextInfo: { pairedMediaType: 6, statusSourceType: 0 } },
      messageContextInfo: { messageAssociation: { associationType: 12, parentMessageKey: msg.key } },
    }, {});
  },
};
