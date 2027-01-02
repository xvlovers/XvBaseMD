import { extractTargetPhone, normalizePhone } from '../../src/identity/identity.js';
import { msg, ownerText } from '../../src/ui/ui.js';

export default {
  name: 'owner',
  command: ['owner', 'addowner', 'delowner', 'removeowner'],
  run: async (ctx) => {
    switch (ctx.command) {
      case 'owner': {
        if (!ctx.isOwnerUser) {
          const total = new Set([
            ctx.botPhone, ...ctx.config.envOwners, ...ctx.db.owners,
          ].filter(Boolean)).size;
          return ctx.reply(`Bot ini punya ${total} owner.`);
        }
        await ctx.reply(ownerText({
          botPhone: ctx.botPhone,
          envOwners: ctx.config.envOwners,
          dbOwners: ctx.db.owners,
        }));
        break;
      }

      case 'addowner': {
        if (!ctx.isOwnerUser) return ctx.reply(msg.ownerOnly);
        const target = extractTargetPhone(ctx.m, ctx.args);
        if (!target) return ctx.reply(msg.addOwnerUsage);
        if (target === normalizePhone(ctx.botPhone)) return ctx.reply(msg.addOwnerBot);
        if (ctx.config.envOwners.includes(target)) return ctx.reply(msg.addOwnerExists(target));
        const r = ctx.db.addOwner(target);
        if (r === 'invalid') return ctx.reply(msg.invalidNumber);
        await ctx.reply(
          r === 'exists' ? msg.addOwnerExists(target) : msg.addOwnerOk(target),
        );
        break;
      }

      case 'delowner':
      case 'removeowner': {
        if (!ctx.isOwnerUser) return ctx.reply(msg.ownerOnly);
        const target = extractTargetPhone(ctx.m, ctx.args);
        if (!target) return ctx.reply(msg.delOwnerUsage);
        if (target === normalizePhone(ctx.botPhone)) return ctx.reply(msg.delOwnerBot);
        if (ctx.config.envOwners.includes(target)) return ctx.reply(msg.delOwnerEnv);
        const r = ctx.db.removeOwner(target);
        if (r === 'invalid') return ctx.reply(msg.invalidNumber);
        await ctx.reply(
          r === 'not-found' ? msg.delOwnerNotFound(target) : msg.delOwnerOk(target),
        );
        break;
      }
    }
  },
};