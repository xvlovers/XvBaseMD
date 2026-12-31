import { handleExec } from '../../src/exec.js';
import { msg } from '../../src/ui.js';

export default {
  name: 'shell',
  command: ['sh', 'shell', 'exec'],
  noPrefix: ['$ '],
  owner: true,
  run: async (ctx) => {
    const code = ctx.args?.trim();
    if (!code) return ctx.reply(msg.execUsage);
    await handleExec({ sock: ctx.sock, m: ctx.m, code });
  },
};