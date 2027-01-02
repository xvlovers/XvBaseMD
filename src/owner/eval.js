
import util from 'node:util';
import { createRequire } from 'node:module';
import * as baileys from '@whiskeysockets/baileys';
import { truncate } from '../utils/helper.js';

const require = createRequire(import.meta.url);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function inspectOutput(value) {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (value instanceof Error) return value.stack || value.message;
  if (Buffer.isBuffer(value)) return `<Buffer ${value.length} bytes>`;
  if (typeof value === 'string') return value;
  if (typeof value === 'function') return value.toString();
  return util.inspect(value, {
    depth: 4, colors: false, maxArrayLength: 50, maxStringLength: 2000,
  });
}

export async function handleEval({ sock, m, code, db, config, store, plugins, crmstore }) {
  const jid = m.key.remoteJid;
  if (!jid || !code?.trim()) return;

  const send = async (text) => {
    await sock.sendMessage(jid, { text: truncate(text) }, { quoted: m }).catch(() => {});
  };

  const print = async (...args) => {
    const out = args.length === 1 ? inspectOutput(args[0]) : util.format(...args);
    await send(out);
  };

  let groupMetadata = null;
  let participants = [];
  if (jid.endsWith('@g.us')) {
    try {
      groupMetadata = await sock.groupMetadata(jid);
      participants = groupMetadata?.participants || [];
    } catch {}
  }

  const mCompat = {
    ...m,
    chat: jid,
    reply: (t) => sock.sendMessage(jid, { text: String(t) }, { quoted: m }),
  };

  const context = {
    print, m: mCompat, require,
    sock, conn: sock, client: sock, bot: sock,
    baileys, groupMetadata, participants,
    jid, chat: jid,
    db, config, store, plugins, crmstore,
    global, console, process, Buffer,
    setTimeout, setInterval, clearTimeout, clearInterval,
    util,
  };

  const keys = Object.keys(context);
  const vals = Object.values(context);

  let result, tried = false;
  try {
    const fn = new AsyncFunction(...keys, `return (${code})`);
    result = await fn(...vals);
    tried = true;
  } catch (err) {
    if (!(err instanceof SyntaxError)) { result = err; tried = true; }
  }
  if (!tried) {
    try {
      const fn = new AsyncFunction(...keys, code);
      result = await fn(...vals);
    } catch (err) { result = err; }
  }
  if (result !== undefined) await send(inspectOutput(result));
}