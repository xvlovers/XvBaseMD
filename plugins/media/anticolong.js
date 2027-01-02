import { generateWAMessageFromContent, prepareWAMessageMedia, downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { getContextInfo } from '../../src/identity/identity.js';

function buildExif(metadata) {
  const json = Buffer.from(JSON.stringify(metadata), 'utf-8');
  const exif = Buffer.concat([
    Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00]),
    Buffer.alloc(4),
    Buffer.from([0x16, 0x00, 0x00, 0x00]),
    json,
  ]);
  exif.writeUInt32LE(json.length, 14);
  return exif;
}

function setWebpExif(webp, metadata) {
  if (webp.slice(0, 4).toString() !== 'RIFF' || webp.slice(8, 12).toString() !== 'WEBP') throw new Error('Bukan WEBP');
  const chunks = [];
  let offset = 12;
  while (offset + 8 <= webp.length) {
    const type = webp.slice(offset, offset + 4).toString();
    const size = webp.readUInt32LE(offset + 4);
    const end = offset + 8 + size + (size % 2);
    if (end > webp.length) break;
    if (type !== 'EXIF') chunks.push(webp.slice(offset, end));
    offset = end;
  }
  const exifData = buildExif(metadata);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(exifData.length, 0);
  const exifChunk = Buffer.concat([Buffer.from('EXIF'), size, exifData, exifData.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks, exifChunk]);
  const riffSize = Buffer.alloc(4);
  riffSize.writeUInt32LE(body.length, 0);
  return Buffer.concat([Buffer.from('RIFF'), riffSize, body]);
}

export default {
  name: 'anticolong',
  command: ['anticolong', 'sprem', 'setattr'],
  run: async (ctx) => {
    const qm = getContextInfo(ctx.m)?.quotedMessage;
    const sticker = qm?.stickerMessage;
    if (!sticker) return ctx.reply('❌ Reply stiker dulu.');
    const stream = await downloadContentFromMessage(sticker, 'sticker');
    const buf = await toBuffer(stream);
    const metadata = {
      'sticker-pack-id': 'com.xvbot.anticolong',
      'sticker-pack-name': ctx.args.trim() || 'XvBot',
      'sticker-pack-publisher': 'Xvlovers',
      'is-from-user-created-pack': 1,
      'is-text-sticker': 1,
    };
    const finalBuf = setWebpExif(buf, metadata);
    const media = await prepareWAMessageMedia({ sticker: finalBuf }, { upload: ctx.sock.waUploadToServer });
    const msg = generateWAMessageFromContent(ctx.jid, {
      messageContextInfo: {
        limitSharingV2: {
          sharingLimited: true,
          trigger: 'CHAT_SETTING',
          limitSharingSettingTimestamp: Date.now().toString(),
          initiatedByMe: true,
        },
      },
      stickerMessage: { ...media.stickerMessage, isAnimated: sticker.isAnimated || false, isAvatar: true, isAiSticker: true },
    }, { quoted: ctx.m, userJid: ctx.sock.user.id });
    return ctx.sock.relayMessage(ctx.jid, msg.message, { messageId: msg.key.id });
  },
};
