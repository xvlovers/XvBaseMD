import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
} from '@whiskeysockets/baileys';
import { getPlugins } from '../../src/plugin/loader.js';
import { isGroupJid } from '../../src/utils/helper.js';
import { buildVCardContext } from '../../src/ui/vcard.js';
import { getOrPrepareMedia, invalidate } from '../../src/engines/media-cache.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const IMAGE_PATH = path.join(here, '../../media/menu.jpg');
const IMAGE_URL = 'https://i.imgur.com/1d6Cf8n.jpeg';
const CHANNEL_URL = 'https://whatsapp.com/channel/0029VbCKJpb6LwHpbtC1mb3E';
const CACHE_KEY = `menu:${IMAGE_URL}`;
const VIEW_ONCE_MENU = false;

const PROMO_TEXT = 'XvBot Channel';
const PROMO_URL = CHANNEL_URL;
const PROMO_CODE = 'XvBot';
const PROMO_TTL = 7 * 24 * 60 * 60 * 1000;

const boldMap = {
  'A': '𝗔', 'B': '𝗕', 'C': '𝗖', 'D': '𝗗', 'E': '𝗘', 'F': '𝗙', 'G': '𝗚', 'H': '𝗛',
  'I': '𝗜', 'J': '𝗝', 'K': '𝗞', 'L': '𝗟', 'M': '𝗠', 'N': '𝗡', 'O': '𝗢', 'P': '𝗣',
  'Q': '𝗤', 'R': '𝗥', 'S': '𝗦', 'T': '𝗧', 'U': '𝗨', 'V': '𝗩', 'W': '𝗪', 'X': '𝗫',
  'Y': '𝗬', 'Z': '𝗭',
  'a': '𝗮', 'b': '𝗯', 'c': '𝗰', 'd': '𝗱', 'e': '𝗲', 'f': '𝗳', 'g': '𝗴', 'h': '𝗵',
  'i': '𝗶', 'j': '𝗷', 'k': '𝗸', 'l': '𝗹', 'm': '𝗺', 'n': '𝗻', 'o': '𝗼', 'p': '𝗽',
  'q': '𝗾', 'r': '𝗿', 's': '𝘀', 't': '𝘁', 'u': '𝘂', 'v': '𝘃', 'w': '𝘄', 'x': '𝘅',
  'y': '𝘆', 'z': '𝘇',
  '0': '𝟬', '1': '𝟭', '2': '𝟮', '3': '𝟯', '4': '𝟰', '5': '𝟱', '6': '𝟲', '7': '𝟳',
  '8': '𝟴', '9': '𝟵',
};

function bold(str) {
  return String(str).split('').map((c) => boldMap[c] || c).join('');
}

function buildBizNode() {
  return {
    tag: 'biz',
    attrs: {
      actual_actors: '2',
      host_storage: '2',
      privacy_mode_ts: String(Math.floor(Date.now() / 1000)),
    },
    content: [{
      tag: 'interactive',
      attrs: { type: 'native_flow', v: '1' },
      content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
    }],
  };
}

function buildMenuParams() {
  return JSON.stringify({
    limited_time_offer: {
      text: PROMO_TEXT,
      url: PROMO_URL,
      copy_code: PROMO_CODE,
      expiration_time: Date.now() + PROMO_TTL,
    },
    bottom_sheet: {
      in_thread_buttons_limit: 1,
      divider_indices: [0, 1],
      list_title: 'Daftar Menu',
      button_title: 'Pilih Menu',
    },
  });
}

function visibleCats(plugins, { isOwnerUser, isGroup }) {
  const byCat = new Map();
  for (const p of plugins.list) {
    if (p.owner && !isOwnerUser) continue;
    if (p.group && !isGroup) continue;
    if (!byCat.has(p.category)) byCat.set(p.category, []);
    byCat.get(p.category).push(p);
  }
  return byCat;
}

function sortedCategories(byCat) {
  return [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function buildCategoryRows(byCat, prefix) {
  const rows = sortedCategories(byCat).map(([name, items]) => ({
    header: '',
    title: bold(name.toUpperCase()),
    description: `${items.length} command`,
    id: `${prefix}menu ${name}`,
  }));
  rows.push({
    header: '',
    title: '✧ ALL MENU',
    description: 'Semua command',
    id: `${prefix}allmenu`,
  });
  return rows;
}

function buildSingleSelect(byCat, prefix, title = '✧ List Menu') {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title,
      icon: 'DOCUMENT',
      sections: [{
        title: '✧ Pilih Menu',
        highlight_label: '',
        rows: buildCategoryRows(byCat, prefix),
      }],
    }),
  };
}

function categoryMenuText(items, prefix) {
  return items
    .slice()
    .sort((a, b) => (a.command[0] || '').localeCompare(b.command[0] || ''))
    .map((p) => `${prefix}${p.command[0] || p.name}`)
    .join('\n');
}

async function getMenuMedia(sock) {
  return getOrPrepareMedia(
    sock,
    CACHE_KEY,
    async () => {
      if (fs.existsSync(IMAGE_PATH)) {
        return prepareWAMessageMedia(
          { image: fs.readFileSync(IMAGE_PATH) },
          { upload: sock.waUploadToServer },
        );
      }
      return prepareWAMessageMedia(
        { image: { url: IMAGE_URL } },
        { upload: sock.waUploadToServer },
      );
    },
  );
}

async function sendInteractive(ctx, { bodyText, footerText, buttons, mentions }) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const media = await getMenuMedia(ctx.sock);

      const interactive = {
        header: {
          hasMediaAttachment: true,
          imageMessage: media.imageMessage,
        },
        body: { text: bodyText },
        footer: { text: footerText },
        nativeFlowMessage: {
          buttons,
          messageParamsJson: buildMenuParams(),
          messageVersion: 1,
        },
        contextInfo: buildVCardContext(ctx.m, mentions),
      };

      let content = { interactiveMessage: interactive };
      if (VIEW_ONCE_MENU) {
        content = { viewOnceMessage: { message: content } };
      }

      const fullMsg = generateWAMessageFromContent(ctx.jid, content, {});
      return await ctx.sock.relayMessage(ctx.jid, fullMsg.message, {
        messageId: fullMsg.key.id,
        additionalNodes: [buildBizNode()],
      });
    } catch (err) {
      lastErr = err;
      console.error('[MENU] sendInteractive err:', err.message || err);
      invalidate(CACHE_KEY);
    }
  }
  throw lastErr;
}

function getSenderInfo(ctx) {
  const key = ctx.m.key || {};
  const jid = key.participant || (ctx.jid.endsWith('@g.us') ? null : ctx.jid);
  if (!jid) return { jid: null, phone: '', name: ctx.m.pushName || 'user' };
  const phone = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
  return { jid, phone, name: ctx.m.pushName || 'user' };
}

export async function warmup({ sock }) {
  try {
    await getMenuMedia(sock);
  } catch (err) {
    console.error('[MENU] warmup err:', err.message || err);
  }
}

export default {
  name: 'menu',
  command: ['menu', 'help', 'allmenu'],
  warmup,
  run: async (ctx) => {
    const isGroup = isGroupJid(ctx.jid);
    const plugins = getPlugins();
    const byCat = visibleCats(plugins, { isOwnerUser: ctx.isOwnerUser, isGroup });
    const prefix = ctx.config.prefix;
    const sender = getSenderInfo(ctx);
    const mentions = sender.jid ? [sender.jid] : [];

    if (ctx.command === 'allmenu') {
      const total = [...byCat.values()].reduce((a, b) => a + b.length, 0);
      const lines = [
        `*${bold(ctx.config.botName.toUpperCase())}*`,
        `${total} command · ${byCat.size} kategori · mode ${ctx.mode}`,
        '',
      ];
      for (const [cat, items] of sortedCategories(byCat)) {
        const cmds = items
          .slice()
          .sort((a, b) => (a.command[0] || '').localeCompare(b.command[0] || ''))
          .map((p) => `${prefix}${p.command[0] || p.name}`);
        lines.push(`*${bold(cat.toUpperCase())}*  _${items.length}_`);
        for (let i = 0; i < cmds.length; i += 3) {
          lines.push(cmds.slice(i, i + 3).join('   '));
        }
        lines.push('');
      }
      const bodyText = lines.join('\n').trim();
      try {
        await sendInteractive(ctx, {
          bodyText,
          footerText: `© ${ctx.config.botName}`,
          mentions,
          buttons: [
            buildSingleSelect(byCat, prefix, 'List Menu'),
            {
              name: 'quick_reply',
              buttonParamsJson: JSON.stringify({
                display_text: 'Menu Utama',
                id: `${prefix}menu`,
                icon: 'DEFAULT',
              }),
            },
            {
              name: 'cta_url',
              buttonParamsJson: JSON.stringify({
                display_text: 'Channel',
                url: CHANNEL_URL,
                webview_interaction: true,
              }),
            },
          ],
        });
      } catch (err) {
        console.error('[MENU] allmenu err:', err);
        await ctx.reply(bodyText);
      }
      return;
    }

    const catArg = ctx.args.trim().toLowerCase();

    if (!catArg) {
      const total = [...byCat.values()].reduce((a, b) => a + b.length, 0);
      const greet = sender.phone ? `Halo @${sender.phone} 👋` : `Halo ${sender.name} 👋`;
      const bodyText = [
        greet,
        '',
        `Bot  : ${ctx.config.botName}`,
        `Mode : ${ctx.mode}`,
        `Cmd  : ${total}`,
        `Cat  : ${byCat.size}`,
        '',
        'Pilih kategori dari tombol di bawah.',
      ].join('\n');

      try {
        await sendInteractive(ctx, {
          bodyText,
          footerText: `© ${ctx.config.botName}`,
          mentions,
          buttons: [
            buildSingleSelect(byCat, prefix, '✧ List Menu'),
            {
              name: 'quick_reply',
              buttonParamsJson: JSON.stringify({
                display_text: '✧ All Menu',
                id: `${prefix}allmenu`,
                icon: 'REVIEW',
              }),
            },
            {
              name: 'cta_url',
              buttonParamsJson: JSON.stringify({
                display_text: 'Channel',
                url: CHANNEL_URL,
                webview_interaction: true,
              }),
            },
          ],
        });
      } catch (err) {
        console.error('[MENU] main err:', err);
        await ctx.reply(bodyText);
      }
      return;
    }

    const items = byCat.get(catArg);
    if (!items) {
      return ctx.reply(
        `❌ Kategori "${catArg}" tidak ada.\n\nTersedia: ${[...byCat.keys()].join(', ')}`,
      );
    }

    const bodyText = [
      `📂 *${bold(catArg.toUpperCase())}*`,
      '',
      categoryMenuText(items, prefix),
    ].join('\n');

    try {
      await sendInteractive(ctx, {
        bodyText,
        footerText: `© ${ctx.config.botName} · ${items.length} command`,
        buttons: [
          buildSingleSelect(byCat, prefix, '✧ Pindah Menu'),
          {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
              display_text: '✧ Menu Utama',
              id: `${prefix}menu`,
              icon: 'DEFAULT',
            }),
          },
          {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
              display_text: '✧ All Menu',
              id: `${prefix}allmenu`,
              icon: 'REVIEW',
            }),
          },
        ],
      });
    } catch (err) {
      console.error('[MENU] cat err:', err);
      await ctx.reply(bodyText);
    }
  },
};