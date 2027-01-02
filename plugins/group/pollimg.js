import crypto from 'node:crypto';
import { prepareWAMessageMedia, generateWAMessageFromContent, proto } from '@whiskeysockets/baileys';

export default {
  name: 'pollimg',
  command: ['pollimg', 'pollgambar'],
  group: true,
  run: async (ctx) => {
    const parts = ctx.args.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 5 || parts.length % 2 === 0) {
      return ctx.reply('❌ Usage:.pollimg Pertanyaan|Opsi1|https://gambar1|Opsi2|https://gambar2');
    }
    const [question, ...rest] = parts;
    const values = [];
    for (let i = 0; i < rest.length; i += 2) values.push({ name: rest[i], image: { url: rest[i + 1] } });
    const hashOpt = (name, sha) => crypto.createHash('sha256')
      .update(crypto.createHash('sha256').update(String(name)).digest('hex') + (sha ? Buffer.from(sha).toString('base64') : ''))
      .digest('hex');
    const images = await Promise.all(values.map(async (item) => {
      const { imageMessage } = await prepareWAMessageMedia({ image: item.image }, { upload: ctx.sock.waUploadToServer });
      return { name: item.name, imageMessage, optionHash: hashOpt(item.name, imageMessage.fileSha256) };
    }));
    const parent = generateWAMessageFromContent(ctx.jid, {
      pollCreationMessageV3: {
        name: question,
        selectableOptionsCount: 1,
        options: images.map(({ name, optionHash }) => ({ optionName: name, optionHash })),
        pollContentType: proto.Message.PollContentType.IMAGE,
      },
      messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    }, {});
    await ctx.sock.relayMessage(ctx.jid, parent.message, {
      messageId: parent.key.id,
      additionalNodes: [{ tag: 'meta', attrs: { polltype: 'creation', contenttype: 'image' } }],
    });
    for (const { imageMessage } of images) {
      const child = proto.Message.create({
        messageContextInfo: {
          messageAssociation: {
            parentMessageKey: parent.key,
            associationType: proto.MessageAssociation.AssociationType.MEDIA_POLL,
          },
        },
        pollCreationOptionImageMessage: { message: { imageMessage } },
      });
      await ctx.sock.relayMessage(ctx.jid, child, {
        messageId: crypto.randomUUID(),
        additionalNodes: [{ tag: 'meta', attrs: { message_association_type: 'media_poll' } }],
      });
    }
  },
};
