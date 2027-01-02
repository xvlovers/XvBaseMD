import {
  getGroupMeta, botIsAdmin, botParticipant, isAdmin, isSuperAdmin,
  resolveTargets, shortUser, statusOk, statusLabel,
} from '../../src/group/group.js';

export default {
  name: 'demote',
  command: ['demote', 'unadm'],
  group: true,
  admin: true,
  run: async (ctx) => {
    const meta = await getGroupMeta(ctx.sock, ctx.jid);
    if (!botIsAdmin(meta, ctx.sock.user?.id)) return ctx.reply('❌ Bot bukan admin grup.');

    const botP = botParticipant(meta, ctx.sock.user?.id);
    const botSuper = isSuperAdmin(botP);

    const targets = resolveTargets(ctx.m, meta.participants || [], ctx.args);
    if (!targets.length) return ctx.reply('❌ Reply/mention/nomor target.');

    const valid = [];
    const skipped = [];
    for (const t of targets) {
      if (!t.participant) { skipped.push(t.jid); continue; }
      if (!isAdmin(t.participant)) { skipped.push(t.jid); continue; }
      if (isSuperAdmin(t.participant) && !botSuper) { skipped.push(t.jid); continue; }
      valid.push(t.jid);
    }
    if (!valid.length) return ctx.reply('❌ Tidak ada target valid.');

    try {
      const res = await ctx.sock.groupParticipantsUpdate(ctx.jid, valid, 'demote');
      const ok = [], fail = [];
      for (let i = 0; i < valid.length; i++) {
        const r = res?.[i] || {};
        (statusOk(r.status) ? ok : fail).push({ jid: valid[i], status: r.status });
      }
      if (ok.length) await ctx.reply(`✅ Demote: ${ok.map((x) => shortUser(x.jid)).join(', ')}`);
      if (fail.length) await ctx.reply(
        `⚠️ Gagal:\n${fail.map((x) => `• ${shortUser(x.jid)} — ${statusLabel(x.status)}`).join('\n')}`,
      );
      if (skipped.length) await ctx.reply(`ℹ️ Dilewati: ${skipped.map(shortUser).join(', ')}`);
    } catch (err) {
      await ctx.reply(`❌ ${err.message || err}`);
    }
  },
};