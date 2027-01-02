import { getContextInfo } from '../../src/identity/identity.js';
import crmstore from '../../src/database/crmstore.js';

const ignoredTags = new Set([
  'device-identity', 'quality_control', 'enc', 'hsm', 'verified_name',
  'multicast', 'reporting', 'unavailable', 'rcat',
]);

const ignoredAttributes = new Set([
  'id', 'from', 'to', 'participant', 'recipient', 'type', 'sts',
  'verified_level', 'notify', 'addressing_mode', 'verified_name',
  'participant_pn', 't', 'count',
]);

function extractAttrs(node) {
  if (!node?.attrs || typeof node.attrs !== 'object' || Array.isArray(node.attrs)) return {};
  const attrs = { ...node.attrs };
  for (const k of ignoredAttributes) delete attrs[k];
  return attrs;
}

function filterNodes(nodes) {
  return (nodes || []).filter((v) => !ignoredTags.has(v?.tag));
}

export default {
  name: 'relay',
  command: ['relay'],
  owner: true,
  run: async (ctx) => {
    const ci = getContextInfo(ctx.m);
    if (!ci?.quotedMessage) return ctx.reply('❌ Reply pesan yang mau di-relay.');

    const id = ci.stanzaId;
    const chat = ctx.jid;
    const loaded = crmstore.loadMessage(id, chat);
    const source = loaded?.message || ci.quotedMessage;
    if (!source) return ctx.reply('❌ Message tidak ditemukan.');

    const node = crmstore.loadNode(id, chat);
    const options = {};
    const attrs = extractAttrs(node);
    if (Object.keys(attrs).length) options.additionalAttributes = attrs;
    const filtered = filterNodes(node?.content);
    if (filtered.length) options.additionalNodes = filtered;

    try {
      const newId = await ctx.sock.relayMessage(chat, source, options);
      await ctx.reply(`✅ Relayed: ${newId}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};