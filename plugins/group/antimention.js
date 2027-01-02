import { guardTarget, deleteMsg, warn, toggleRun, unwrap } from './_anti-common.js';

function isStatusMention(m) {
  const msg = unwrap(m.message);
  if (msg.groupStatusMentionMessage || msg.statusMentionMessage) return true;

  const inner = msg.groupStatusMentionMessage?.message?.protocolMessage || msg.protocolMessage;
  if (inner?.type === 'STATUS_MENTION_MESSAGE' || inner?.type === 25) return true;
  return false;
}

export default {
  name: 'antimention',
  command: ['antimention', 'antimentionstatus'],
  group: true,
  admin: true,
  priority: 15,

  onMessage: async (ctx) => {
    if (!ctx.db.getGuards(ctx.jid).antimention) return;
    if (!isStatusMention(ctx.m)) return;
    const target = await guardTarget(ctx, 'antimention');
    if (!target) return;
    ctx.__handled = true;
    if (await deleteMsg(ctx)) {
      await warn(ctx, target.senderJid, '🚫 mention status ke grup dilarang.');
    }
  },

  run: toggleRun(
    'antimention',
    '🚫 *Antimention status*',
    'Mention status WA ke grup otomatis dihapus. Admin & owner bebas.',
  ),
};
