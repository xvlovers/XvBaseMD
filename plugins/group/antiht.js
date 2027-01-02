import { guardTarget, deleteMsg, toggleRun, allContextInfos, userOf } from './_anti-common.js';
import { sendSprText } from '../../src/engines/spr.js';

function hidetagCount(ctx) {
  let max = 0;
  for (const ci of allContextInfos(ctx.m.message)) {
    const mentions = ci.mentionedJid || [];
    if (!mentions.length) continue;
    const visible = mentions.filter((j) => ctx.text.includes(`@${userOf(j)}`)).length;
    const hidden = mentions.length - visible;
    if (hidden > max) max = hidden;
  }
  return max;
}

export default {
  name: 'antiht',
  command: ['antiht', 'antihidetag'],
  group: true,
  admin: true,
  priority: 15,

  onMessage: async (ctx) => {
    if (!ctx.db.getGuards(ctx.jid).antiht) return;
    const hidden = hidetagCount(ctx);
    if (hidden < 5) return;
    const target = await guardTarget(ctx, 'antiht');
    if (!target) return;
    ctx.__handled = true;
    await deleteMsg(ctx);
    try {
      await sendSprText(ctx.sock, ctx.jid, [target.senderJid], 'gausah hidetag idiot', {
        afterReadDuration: 20,
      });
    } catch (err) {
      console.error('[antiht] gagal kirim SPR:', err?.message || err);
    }
  },

  run: toggleRun(
    'antiht',
    '🚫 *Anti hidetag*',
    'Hidetag dari member bukan admin dihapus, pengirim ditegur lewat SPR. ' +
    'Admin & owner bebas (pakai .hidetag).',
  ),
};
