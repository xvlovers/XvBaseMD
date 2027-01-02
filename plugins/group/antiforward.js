import { guardTarget, deleteMsg, warn, toggleRun, allContextInfos } from './_anti-common.js';

function isChannelForward(m) {
  for (const ci of allContextInfos(m.message)) {

    if (ci.forwardedNewsletterMessageInfo?.newsletterJid) return true;
    if (ci.forwardedNewsletterMessageInfo) return true;
  }
  return false;
}

export default {
  name: 'antiforward',
  command: ['antiforward', 'antifwd'],
  group: true,
  admin: true,
  priority: 15,

  onMessage: async (ctx) => {
    if (!ctx.db.getGuards(ctx.jid).antiforward) return;
    if (!isChannelForward(ctx.m)) return;
    const target = await guardTarget(ctx, 'antiforward');
    if (!target) return;
    ctx.__handled = true;
    if (await deleteMsg(ctx)) {
      await warn(ctx, target.senderJid, '🚫 forward dari channel WA dilarang di grup ini.');
    }
  },

  run: toggleRun(
    'antiforward',
    '🚫 *Antiforward channel*',
    'Pesan forward dari channel WA otomatis dihapus. Admin & owner bebas.',
  ),
};
