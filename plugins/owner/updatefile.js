import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getContextInfo } from '../../src/identity/identity.js';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const skipDirs = new Set(['node_modules', 'session', 'data', 'logs', '.git', 'media']);
const pending = new Map();

function searchFile(name) {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) walk(path.join(dir, entry.name));
      } else if (entry.name === name) {
        found.push(path.relative(rootDir, path.join(dir, entry.name)));
      }
    }
  };
  walk(rootDir);
  return found;
}

function safeTarget(rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return null;
  const parts = clean.split('/');
  if (skipDirs.has(parts[0]) || parts[0] === '.env') return null;
  const abs = path.join(rootDir, clean);
  if (!abs.startsWith(rootDir + path.sep)) return null;
  return { rel: clean, abs };
}

async function downloadQuoted(ctx) {
  const ci = getContextInfo(ctx.m);
  const qm = ci?.quotedMessage;
  const doc = qm?.documentMessage || qm?.documentWithCaptionMessage?.message?.documentMessage;
  if (!doc) return null;
  const { downloadContentFromMessage, toBuffer } = await import('@whiskeysockets/baileys');
  const stream = await downloadContentFromMessage(doc, 'document');
  const buf = await toBuffer(stream);
  return { buf, fileName: doc.fileName || 'file' };
}

function writeFile(target, buf) {
  fs.mkdirSync(path.dirname(target.abs), { recursive: true });
  const tmp = `${target.abs}.tmp-${Date.now()}`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, target.abs);
}

export default {
  name: 'updatefile',
  command: ['updatefile', 'updatefilenew', 'updatefilecancel'],
  owner: true,
  run: async (ctx) => {
    const key = ctx.candidates?.[0] || ctx.jid;
    if (ctx.command === 'updatefilecancel') {
      pending.delete(key);
      return ctx.reply('✅ Update file dibatalkan.');
    }
    if (ctx.command === 'updatefilenew') {
      const item = pending.get(key);
      if (!item) return ctx.reply('❌ Tidak ada file pending. Reply file lalu ketik .updatefile dulu.');
      pending.delete(key);
      const target = safeTarget(ctx.args.trim() || item.suggested);
      if (!target) return ctx.reply('❌ Path tidak valid / terlarang (session, data, .env tidak bisa).');
      const existed = fs.existsSync(target.abs);
      writeFile(target, item.buf);
      return ctx.reply(`✅ File ${existed ? 'di-replace' : 'baru dibuat'}: ${target.rel} (${item.buf.length} bytes)\nRestart bot kalau file core/engine, plugin baru langsung kepakai setelah reload.`);
    }
    let file;
    try {
      file = await downloadQuoted(ctx);
    } catch (err) {
      return ctx.reply(`❌ Gagal download file: ${err.message}`);
    }
    if (!file) {
      return ctx.reply('❌ Usage:\n.updatefile (reply file, otomatis cari & replace)\n.updatefile src/nama.js (reply file, custom path)');
    }
    const custom = ctx.args.trim();
    if (custom) {
      const target = safeTarget(custom);
      if (!target) return ctx.reply('❌ Path tidak valid / terlarang (session, data, .env tidak bisa).');
      if (fs.existsSync(target.abs)) {
        writeFile(target, file.buf);
        return ctx.reply(`✅ File di-replace: ${target.rel} (${file.buf.length} bytes)`);
      }
      pending.set(key, { buf: file.buf, suggested: target.rel });
      return ctx.reply(`❓ File tidak ditemukan: ${target.rel}\nMau buat jadi file baru?\nKetik .updatefilenew untuk buat, .updatefilecancel untuk batal.`);
    }
    const matches = searchFile(path.basename(file.fileName));
    if (matches.length === 1) {
      const target = safeTarget(matches[0]);
      writeFile(target, file.buf);
      return ctx.reply(`✅ File di-replace: ${target.rel} (${file.buf.length} bytes)`);
    }
    if (matches.length > 1) {
      pending.set(key, { buf: file.buf, suggested: matches[0] });
      return ctx.reply(`❓ File ${file.fileName} ketemu di ${matches.length} tempat:\n${matches.map((m) => `• ${m}`).join('\n')}\nPilih dengan .updatefilenew <path>`);
    }
    pending.set(key, { buf: file.buf, suggested: file.fileName });
    return ctx.reply(`❓ File tidak ditemukan: ${file.fileName}\nMau buat jadi file baru?\nKetik .updatefilenew <path> contoh .updatefilenew plugins/tools/${file.fileName}\natau .updatefilecancel untuk batal.`);
  },
};
