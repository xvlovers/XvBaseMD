import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { getContextInfo } from '../../src/identity/identity.js';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const storeFile = path.join(rootDir, 'data', 'tspk.json');

function load() {
  try { return JSON.parse(fs.readFileSync(storeFile, 'utf8')); } catch { return {}; }
}
function save(data) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  fs.writeFileSync(storeFile, JSON.stringify(data));
}

export default {
  name: 'tspk',
  command: ['tspk', 'addtspk', 'deltspk', 'listtspk'],
  run: async (ctx) => {
    const sender = ctx.candidates?.[0] || ctx.jid;
    const data = load();
    data[sender] ||= [];
    const pack = data[sender];
    if (ctx.command === 'listtspk') {
      return ctx.reply(pack.length ? `📦 Pack kamu: ${pack.length} stiker.` : '📦 Pack kosong. Reply stiker + .addtspk');
    }
    if (ctx.command === 'tspk') {
      if (!pack.length) return ctx.reply('❌ Pack kosong, tambahkan dulu dengan .addtspk');
      for (const item of pack) {
        await ctx.sock.sendMessage(ctx.jid, { sticker: Buffer.from(item.buffer, 'base64') }, { quoted: ctx.m });
      }
      return ctx.reply(`✅ ${pack.length} stiker pack terkirim.`);
    }
    const sticker = getContextInfo(ctx.m)?.quotedMessage?.stickerMessage;
    if (!sticker) return ctx.reply('❌ Reply stiker dulu.');
    const sha = Buffer.from(sticker.fileSha256).toString('hex');
    if (ctx.command === 'deltspk') {
      const idx = pack.findIndex((v) => v.sha === sha);
      if (idx === -1) return ctx.reply('❌ Stiker tidak ada di pack.');
      pack.splice(idx, 1);
      save(data);
      return ctx.reply(`✅ Dihapus. Sisa ${pack.length} stiker.`);
    }
    if (pack.some((v) => v.sha === sha)) return ctx.reply('ℹ️ Stiker sudah ada di pack.');
    const stream = await downloadContentFromMessage(sticker, 'sticker');
    const buf = await toBuffer(stream);
    pack.push({ sha, buffer: buf.toString('base64'), isAnimated: Boolean(sticker.isAnimated) });
    save(data);
    return ctx.reply(`✅ Ditambahkan. Total ${pack.length} stiker di pack.`);
  },
};
