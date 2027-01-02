import crmstore from '../../src/database/crmstore.js';
import { truncate } from '../../src/utils/helper.js';

const ignoredKeys = new Set(['messageContextInfo', 'senderKeyDistributionMessage']);

function preview(msg) {
  if (!msg) return '-';
  if (typeof msg.conversation === 'string') return msg.conversation;
  if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
  if (msg.imageMessage) return msg.imageMessage.caption ? `📷 ${msg.imageMessage.caption}` : '📷 Image';
  if (msg.videoMessage) return msg.videoMessage.caption ? `🎥 ${msg.videoMessage.caption}` : '🎥 Video';
  if (msg.audioMessage) return '🎵 Audio';
  if (msg.stickerMessage) return '🎨 Sticker';
  if (msg.documentMessage) return msg.documentMessage.fileName || '📄 Document';
  if (msg.reactionMessage) return `💬 Reaction ${msg.reactionMessage.text || ''}`.trim();
  const type = Object.keys(msg).find((v) => !ignoredKeys.has(v)) || 'unknown';
  return type;
}

export default {
  name: 'lastchat',
  command: ['lastchat', 'lc'],
  owner: true,
  run: async (ctx) => {
    const limit = Math.min(Math.max(Number(ctx.args.trim()) || 10, 1), 100);
    const rows = crmstore.getMessages(ctx.jid, limit).reverse();
    if (!rows.length) return ctx.reply('❌ Tidak ada pesan di store untuk chat ini.');

    const lines = rows.map((row, i) => {
      const mmsg = row.data;
      const senderRaw = mmsg?.key?.fromMe
        ? 'Me'
        : mmsg?.key?.participant || row.sender || mmsg?.key?.remoteJid || '-';
      const sender = String(senderRaw).split('@')[0];
      const type = Object.keys(mmsg?.message || {}).find((v) => !ignoredKeys.has(v)) || '-';
      const p = String(preview(mmsg?.message)).replace(/\n/g, ' ').slice(0, 120);
      const time = new Date((row.timestamp || 0) * 1000).toLocaleTimeString('id-ID');
      return `${String(i + 1).padStart(2, '0')} [${time}] ${sender}\n   ${type}: ${p}`;
    });

    const text = `📨 *Last ${rows.length} Chat*\n\n${lines.join('\n')}`;
    await ctx.reply(truncate(text));
  },
};