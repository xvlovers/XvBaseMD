import { getContextInfo } from '../../src/identity/identity.js';
import crmstore from '../../src/database/crmstore.js';
import { msg } from '../../src/ui/ui.js';

function stringify(obj) {
  return JSON.stringify(obj, (k, v) => {
    if (Buffer.isBuffer(v)) return v.toString('base64');
    if (v?.type === 'Buffer' && Array.isArray(v.data)) return Buffer.from(v.data).toString('base64');
    if (v instanceof Uint8Array) return Buffer.from(v).toString('base64');
    return v;
  }, 2);
}

async function sendPayload(ctx, obj, fileName) {
  const raw = stringify(obj);
  if (raw.length > 4000) {
    await ctx.sock.sendMessage(ctx.jid, {
      document: Buffer.from(raw),
      fileName,
      mimetype: 'application/json',
    }, { quoted: ctx.m });
  } else {
    await ctx.reply(raw);
  }
}

export default {
  name: 'crm',
  command: ['crm'],
  owner: true,
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    if (!ci?.quotedMessage) return ctx.reply(msg.crmUsage);
    const id = ci.stanzaId;
    const chat = ctx.jid;

    let stored = crmstore.loadMessage(id, chat);
    if (!stored?.message) {
      stored = {
        key: { id: id || ctx.m.key.id, remoteJid: chat },
        message: ci.quotedMessage,
      };
    }
    const node = crmstore.loadNode(id, chat);

    await sendPayload(ctx, {
      key: stored.key,
      message: stored.message,
      messageTimestamp: stored.messageTimestamp,
      node: node || null,
    }, 'crm.json');
  },
};