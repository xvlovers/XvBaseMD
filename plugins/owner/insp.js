import { getContextInfo } from '../../src/identity/identity.js';
import crmstore from '../../src/database/crmstore.js';
import { msg } from '../../src/ui/ui.js';

const ignoredAttrs = new Set([
  'id', 'from', 'to', 'participant', 'recipient', 'type', 'sts',
  'verified_level', 'notify', 'addressing_mode', 'verified_name',
  'participant_pn', 't', 'count',
]);

function extractAttrs(node) {
  if (!node?.attrs || typeof node.attrs !== 'object' || Array.isArray(node.attrs)) return {};
  const out = { ...node.attrs };
  for (const k of ignoredAttrs) delete out[k];
  return out;
}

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
  name: 'insp',
  command: ['insp', 'inspect'],
  owner: true,
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    if (!ci?.quotedMessage) return ctx.reply(msg.inspUsage);
    const id = ci.stanzaId;
    const loaded = crmstore.loadFullMessage(id, ctx.jid);
    const node = crmstore.loadNode(id, ctx.jid);
    const base = loaded.message ||
      { key: { id, remoteJid: ctx.jid }, message: ci.quotedMessage };

    await sendPayload(ctx, {
      message: base,
      additionalNode: loaded.additionalNode,
      additionalAttributes: extractAttrs(node),
    }, 'insp.json');
  },
};