import {
  checkGroupAdmin,
  isOwner,
  resolveSenderCandidates,
} from '../identity/identity.js';
import { replyVcard, replyPlain } from '../ui/vcard.js';
import { msg } from '../ui/ui.js';

function getText(m) {
  const x = m?.message || {};

  if (x.conversation) return x.conversation;
  if (x.extendedTextMessage?.text) return x.extendedTextMessage.text;
  if (x.imageMessage?.caption) return x.imageMessage.caption;
  if (x.videoMessage?.caption) return x.videoMessage.caption;
  if (x.documentMessage?.caption) return x.documentMessage.caption;

  if (x.buttonsResponseMessage) {
    return x.buttonsResponseMessage.selectedButtonId
      || x.buttonsResponseMessage.selectedDisplayText
      || '';
  }

  if (x.templateButtonReplyMessage) {
    return x.templateButtonReplyMessage.selectedId
      || x.templateButtonReplyMessage.selectedDisplayText
      || '';
  }

  if (x.listResponseMessage) {
    return x.listResponseMessage.singleSelectReply?.selectedRowId
      || x.listResponseMessage.title
      || '';
  }

  if (x.interactiveResponseMessage) {
    const params = x.interactiveResponseMessage.nativeFlowResponseMessage?.paramsJson;
    if (params) {
      try {
        const parsed = JSON.parse(params);
        return parsed.selectedId
          || parsed.selectedRowId
          || parsed.id
          || '';
      } catch {}
    }
    return x.interactiveResponseMessage.body?.text || '';
  }

  if (x.nativeFlowResponseMessage?.paramsJson) {
    try {
      const p = JSON.parse(x.nativeFlowResponseMessage.paramsJson);
      return p.selectedId || p.selectedRowId || p.id || '';
    } catch {}
  }

  return '';
}

export function parseCommand(text, prefix) {
  if (!text || !text.startsWith(prefix)) return null;
  const body = text.slice(prefix.length).trim();
  if (!body) return null;
  const [rawName, ...rest] = body.split(/\s+/);
  return { name: rawName.toLowerCase(), args: rest.join(' '), raw: body };
}

export async function checkPermission(plugin, ctx) {
  const { isOwnerUser, sock, m, jid } = ctx;

  if (plugin.owner && !isOwnerUser) {
    return { ok: false, reason: 'owner' };
  }

  if (plugin.group && !jid.endsWith('@g.us')) {
    return { ok: false, reason: 'group' };
  }

  if (plugin.admin) {
    const cek = await checkGroupAdmin(sock, m);
    if (!cek.isAdmin && !isOwnerUser) {
      return { ok: false, reason: 'admin' };
    }
  }

  return { ok: true };
}

function permMsg(reason) {
  switch (reason) {
    case 'owner': return msg.ownerOnly;
    case 'admin': return msg.adminOnly;
    case 'group': return msg.groupOnly;
    default: return msg.error;
  }
}

function buildCtx({ sock, m, config, db, botPhone, plugins, store, jid, text, candidates, isOwnerUser, mode }) {
  const afterRead = db.autoDisappear ? db.autoDisappearDuration : 0;
  return {
    sock, m, config, db, botPhone, plugins, store,
    jid, text, candidates, isOwnerUser, mode,
    __handled: false,
    reply: (t) => replyVcard(sock, jid, String(t), m, { afterRead }),
    replyPlain: (t) => replyPlain(sock, jid, String(t), m),
  };
}

async function dispatch({ plugin, ctx, args, command, raw }) {
  const perm = await checkPermission(plugin, ctx);
  if (!perm.ok) {
    if (perm.reason === 'owner' && ctx.mode === 'self') return;
    await ctx.reply(permMsg(perm.reason));
    return;
  }

  ctx.args = args;
  ctx.command = command;
  ctx.raw = raw;
  ctx.plugin = plugin;

  try {
    await plugin.run(ctx);
  } catch (err) {
    console.error(`[PLUGIN ${plugin.name}]`, err);
    await ctx.reply(msg.error).catch(() => {});
  }
}

export async function routeMessage(params) {
  const { sock, m, config, db, botPhone, plugins, store } = params;
  const jid = m?.key?.remoteJid;
  if (!jid) return;

  const text = getText(m);

  const candidates = resolveSenderCandidates(m, botPhone);
  const isOwnerUser = isOwner(candidates, {
    botPhone,
    envOwners: config.envOwners,
    dbOwners: db.owners,
  });

  if (jid.endsWith('@g.us') && !isOwnerUser && db.isGroupBanned?.(jid)) return;
  const mode = db.mode;
  const ctx = buildCtx({
    sock, m, config, db, botPhone, plugins, store,
    jid, text, candidates, isOwnerUser, mode,
  });

  if (plugins.byName && jid.endsWith('@g.us')) {
    const hooks = [];
    for (const [, plugin] of plugins.byName) {
      if (typeof plugin.onMessage === 'function') hooks.push(plugin);
    }
    hooks.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    await Promise.all(hooks.map(async (plugin) => {
      if (ctx.__handled) return;
      try {
        await Promise.race([
          plugin.onMessage(ctx),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } catch (err) {
        console.error(`[ONMESSAGE ${plugin.name}]`, err.message || err);
      }
    }));
  }

  if (!text) return;
  if (mode === 'self' && !isOwnerUser) return;

  if (plugins.noPrefixMap) {
    const entries = [...plugins.noPrefixMap].sort((a, b) => b[0].length - a[0].length);
    for (const [np, plugin] of entries) {
      if (!text.startsWith(np)) continue;
      const rest = text.slice(np.length);
      if (rest && !/\s$/.test(np) && !/^\s/.test(rest)) continue;
      const args = rest.trim();
      await dispatch({ plugin, ctx, args, command: np, raw: rest });
      return;
    }
  }

  const parsed = parseCommand(text, config.prefix);
  if (!parsed) return;

  const plugin = plugins.commands.get(parsed.name);
  if (!plugin) {
    if (isOwnerUser) await ctx.reply(msg.unknown(config.prefix));
    return;
  }

  await dispatch({
    plugin,
    ctx,
    args: parsed.args,
    command: parsed.name,
    raw: parsed.raw,
  });
}