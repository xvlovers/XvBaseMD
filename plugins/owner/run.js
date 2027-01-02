import { handleEval } from '../../src/owner/eval.js';
import { msg } from '../../src/ui/ui.js';

export default {
  name: 'run',
  command: ['run', 'eval'],
  noPrefix: ['=> ', '> '],
  owner: true,
  run: async (ctx) => {
    const code = ctx.args?.trim();
    if (!code) return ctx.reply(msg.runUsage);
    await handleEval({
      sock: ctx.sock,
      m: ctx.m,
      code,
      db: ctx.db,
      config: ctx.config,
      store: ctx.store,
      plugins: ctx.plugins,
      crmstore: global.crmstore,
    });
  },
};