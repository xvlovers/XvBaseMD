import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
} from '@whiskeysockets/baileys';
import { runScraper, scraperReady } from '../../src/engines/scraper.js';
import { buildVCardContext } from '../../src/ui/vcard.js';
import { getOrPrepareMedia, invalidate } from '../../src/engines/media-cache.js';

const MAX_PINS = 5;
const MIN_CAROUSEL = 2;

const BIZ_NODE = {
  tag: 'biz',
  attrs: {},
  content: [{
    tag: 'interactive',
    attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
  }],
};

function pinImage(pin) {
  return pin.image_original?.url || pin.image_medium?.url || pin.image_small?.url || null;
}

function pinCaption(pin) {
  const lines = [];
  if (pin.title) lines.push(`📌 ${pin.title}`);
  if (pin.description) lines.push(String(pin.description).slice(0, 150));
  if (pin.board_name) lines.push(`📋 ${pin.board_name}`);
  return lines.join('\n') || '📌 Pin';
}

async function getPinMedia(sock, url) {
  const key = `pin:${url}`;
  return getOrPrepareMedia(
    sock,
    key,
    () => prepareWAMessageMedia(
      { image: { url } },
      { upload: sock.waUploadToServer },
    ),
  );
}

async function buildCard(ctx, pin) {
  const url = pinImage(pin);
  if (!url) return null;
  try {
    const media = await getPinMedia(ctx.sock, url);
    const card = {
      header: {
        hasMediaAttachment: true,
        imageMessage: media.imageMessage,
      },
      body: { text: pinCaption(pin) },
    };

    if (pin.author?.username) {
      card.footer = { text: `@${pin.author.username}` };
    }

    if (pin.pin_url) {
      card.nativeFlowMessage = {
        buttons: [{
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: 'Open Pin',
            icon: 'DEFAULT',
            url: pin.pin_url,
            webview_interaction: true,
          }),
        }],
        messageParamsJson: '{}',
        messageVersion: 1,
      };
    }
    return card;
  } catch (err) {
    console.error('[PINTEREST] card err:', err.message || err);
    invalidate(`pin:${url}`);
    return null;
  }
}

async function sendCarousel(ctx, cards, title) {
  const content = {
    interactiveMessage: {
      body: { text: title },
      footer: { text: `© ${ctx.config.botName}` },
      carouselMessage: {
        cards,
        messageVersion: 1,
      },
      contextInfo: buildVCardContext(ctx.m),
    },
  };
  const fullMsg = generateWAMessageFromContent(ctx.jid, content, {});
  return ctx.sock.relayMessage(ctx.jid, fullMsg.message, {
    messageId: fullMsg.key.id,
    additionalNodes: [BIZ_NODE],
  });
}

async function sendIndividual(ctx, pins) {
  for (const pin of pins) {
    const url = pinImage(pin);
    if (!url) continue;
    try {
      const cap = pinCaption(pin) + (pin.pin_url ? `\n\n🔗 ${pin.pin_url}` : '');
      await ctx.sock.sendMessage(ctx.jid, {
        image: { url },
        caption: cap,
      }, { quoted: ctx.m });
    } catch (err) {
      console.error('[PINTEREST] individual err:', err.message || err);
    }
  }
}

export default {
  name: 'pinterest',
  command: ['pinterest', 'pin'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');

    const raw = ctx.args.trim();
    if (!raw) return ctx.reply('❌ Usage:\n.pin <keyword>\n.pin home');

    const isHome = /^home$/i.test(raw);
    const args = isHome ? ['home'] : ['search', raw];

    const res = await runScraper('pinterest-search.js', args);
    if (!res.ok) return ctx.reply(`❌ ${res.message || 'gagal'}`);

    const pins = (res.data?.pins || []).filter(pinImage).slice(0, MAX_PINS);
    if (!pins.length) return ctx.reply('❌ Tidak ada hasil.');

    await ctx.reply(`📌 Pinterest ${isHome ? 'home' : `"${raw}"`} — siapkan ${pins.length} kartu...`);

    const results = await Promise.all(pins.map((pin) => buildCard(ctx, pin)));
    const cards = results.filter(Boolean);

    if (!cards.length) {
      return ctx.reply('❌ Semua kartu gagal dibangun.');
    }

    const title = isHome ? '📌 Pinterest Home' : `📌 Pinterest: ${raw}`;

    if (cards.length < MIN_CAROUSEL) {
      await ctx.reply('ℹ️ Cuma 1 hasil — kirim individual.');
      return sendIndividual(ctx, pins);
    }

    try {
      await sendCarousel(ctx, cards, title);
    } catch (err) {
      console.error('[PINTEREST] carousel err:', err);
      await ctx.reply(`⚠️ Carousel gagal: ${err.message || err}\nFallback ke individual...`);
      await sendIndividual(ctx, pins);
    }
  },
};