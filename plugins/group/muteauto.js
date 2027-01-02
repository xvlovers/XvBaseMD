import { resolveTargetIds, isSenderInList, isSenderAdmin, isBotAdmin } from './_guard-ids.js';
import { getSenderJid } from '../../src/identity/identity.js';
import { deleteAsBot } from '../../src/group/group-tricks.js';

export default {
  name: 'muteauto',
  command: ['muteauto', 'mauto'],
  group: true,
  admin: true,
  priority: 10,
  onMessage: async (ctx) => {
    const cfg = ctx.db.getMuteAuto(ctx.jid);
    if (!cfg?.enabled || !cfg.users.length) return;

    console.log('[muteauto] check users:', cfg.users.length);

    const matched = await isSenderInList(ctx, cfg.users);
    if (!matched) {
      console.log('[muteauto] sender not in list:', getSenderJid(ctx.m));
      return;
    }
    console.log('[muteauto] sender matched');

    if (ctx.isOwnerUser) {
      console.log('[muteauto] skip: sender owner');
      return;
    }

    const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
    if (!isBotAdmin(meta, ctx.sock.user?.id)) {
      console.log('[muteauto] skip: bot bukan admin');
      return;
    }
    if (isSenderAdmin(meta, getSenderJid(ctx.m))) {
      console.log('[muteauto] skip: sender admin');
      return;
    }

    await deleteAsBot(ctx.sock, ctx.jid, ctx.m.key.id);
    ctx.__handled = true;
  },
  run: async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();

    if (arg === 'on' || arg === 'off') {
      ctx.db.setMuteAutoEnabled(ctx.jid, arg === 'on');
      return ctx.reply(`muteauto: ${arg}`);
    }

    const ids = await resolveTargetIds(ctx);
    if (!ids.length) {
      const cfg = ctx.db.getMuteAuto(ctx.jid);
      return ctx.reply(
        `muteauto: ${cfg.enabled ? 'on' : 'off'}\n` +
        `users: ${cfg.users.length}\n\n` +
        `.muteauto on|off\n` +
        `.muteauto <reply|mention|nomor>\n` +
        `.muteauto un <reply|mention|nomor>`
      );
    }

    const un = /^un\b/i.test(ctx.args.trim());
    if (un) {
      for (const id of ids) ctx.db.removeMuteAutoUser(ctx.jid, id);
      return ctx.reply(`- ${ids.join(', ')}`);
    }

    if (!ctx.db.getMuteAuto(ctx.jid).enabled) ctx.db.setMuteAutoEnabled(ctx.jid, true);
    for (const id of ids) ctx.db.addMuteAutoUser(ctx.jid, id);
    return ctx.reply(`+ ${ids.join(', ')}`);
  },
};