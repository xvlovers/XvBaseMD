import { msg } from '../../src/ui/ui.js';

export default {
  name: 'mode',
  command: ['self', 'public'],
  owner: true,
  run: async (ctx) => {
    const target = ctx.command === 'public' ? 'public' : 'self';
    const changed = ctx.db.setMode(target);
    if (!changed) return ctx.reply(msg.modeSame(target));
    await ctx.reply(msg.modeOk(target));
  },
};