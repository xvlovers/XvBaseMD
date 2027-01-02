import { msg } from '../../src/ui/ui.js';

export default {
  name: 'ping',
  command: ['ping'],
  run: async (ctx) => {
    const start = Date.now();
    const elapsed = Date.now() - start;
    await ctx.reply(msg.ping(elapsed));
  },
};