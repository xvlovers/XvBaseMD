import { getContextInfo } from '../../src/identity/identity.js';
import { savePlugin } from '../../src/plugin/manager.js';
import { reloadPlugins } from '../../src/plugin/loader.js';

async function extractCode(sock, m) {
  const ci = getContextInfo(m);
  if (!ci?.quotedMessage) return null;
  const qm = ci.quotedMessage;

  if (typeof qm.conversation === 'string') return qm.conversation;
  if (qm.extendedTextMessage?.text) return qm.extendedTextMessage.text;

  const doc = qm.documentMessage;
  if (doc) {
    try {
      const { downloadContentFromMessage, toBuffer } = await import('@whiskeysockets/baileys');
      const stream = await downloadContentFromMessage(doc, 'document');
      const buf = await toBuffer(stream);
      return buf ? buf.toString('utf8') : null;
    } catch (err) {
      return { __error: `Gagal download file: ${err.message}` };
    }
  }
  return null;
}

export default {
  name: 'addplugin',
  command: ['addplugin', 'ap'],
  owner: true,
  run: async (ctx) => {
    const parts = ctx.args.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return ctx.reply('❌ Usage: .addplugin <nama> [kategori]\nReply ke pesan berisi kode (teks / file .js)');
    }
    const name = parts[0].replace(/\.js$/i, '');
    const category = parts[1] || 'plugin';

    const code = await extractCode(ctx.sock, ctx.m);
    if (code === null) return ctx.reply('❌ Reply ke pesan berisi kode atau file .js dulu.');
    if (code?.__error) return ctx.reply(`❌ ${code.__error}`);
    if (!code.trim()) return ctx.reply('❌ Kode kosong.');

    const result = savePlugin({ name, category, code });
    if (!result.ok) {
      return ctx.reply(`❌ Syntax error:\n${String(result.error).slice(0, 1500)}`);
    }

    await reloadPlugins();
    await ctx.reply(`✅ Tersimpan: ${result.file}\nReloaded: ${result.name}`);
  },
};