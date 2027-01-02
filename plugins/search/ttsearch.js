import { generateWAMessageFromContent, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { runScraper } from '../../src/engines/scraper.js';
import { buildVCardContext } from '../../src/ui/vcard.js';

const BIZ_NODE = {
  tag: 'biz',
  attrs: {},
  content: [{
    tag: 'interactive',
    attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
  }],
};

function fmt(n) {
  if (n == null) return '-';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}jt`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}rb`;
  return String(n);
}

async function buildCard(ctx, v) {
  if (!v.cover) return null;
  try {
    const media = await prepareWAMessageMedia(
      { image: { url: v.cover } },
      { upload: ctx.sock.waUploadToServer },
    );
    return {
      header: { hasMediaAttachment: true, imageMessage: media.imageMessage },
      body: {
        text: `🎵 ${String(v.title || '(tanpa judul)').slice(0, 120)}\n👤 @${v.author} · ▶️ ${fmt(v.plays)} · ❤️ ${fmt(v.likes)}`,
      },
      footer: { text: 'XvBot TikTok Search' },
      nativeFlowMessage: {
        buttons: [
          {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
              display_text: '⬇️ Download',
              id: `.ttdl ${v.url}`,
            }),
          },
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: '▶️ Buka TikTok',
              url: v.url,
              webview_interaction: true,
            }),
          },
        ],
        messageParamsJson: '{}',
        messageVersion: 1,
      },
    };
  } catch {
    return null;
  }
}

export default {
  name: 'ttsearch',
  command: ['ttsearch', 'tts'],
  run: async (ctx) => {
    const query = ctx.args.trim();
    if (!query) return ctx.reply('❌ Usage: .ttsearch <query>');
    let res;
    try {
      res = await runScraper('ttsearch.js', [query]);
    } catch (err) {
      return ctx.reply(`❌ ${err.message}`);
    }
    const data = res.data?.data || res.data;
    const results = (data?.results || []).slice(0, 10);
    if (!results.length) return ctx.reply('❌ Tidak ada hasil.');
    const cards = (await Promise.all(results.map((v) => buildCard(ctx, v)))).filter(Boolean);
    const contextInfo = buildVCardContext(ctx.m);
    contextInfo.expiration = 0;
    contextInfo.ephemeralSettingTimestamp = Date.now();
    contextInfo.disappearingMode = { initiator: 0, trigger: 1 };
    contextInfo.afterReadDuration = 60;
    if (cards.length >= 2) {
      const content = {
        interactiveMessage: {
          body: { text: `🎵 TikTok Search: ${query}\nGeser, pencet Download buat unduh.\n⏳ Pesan hilang 60 detik setelah dibaca.` },
          footer: { text: `© ${ctx.config.botName}` },
          carouselMessage: { cards, messageVersion: 1 },
          contextInfo,
        },
      };
      const fullMsg = generateWAMessageFromContent(ctx.jid, content, {});
      return ctx.sock.relayMessage(ctx.jid, fullMsg.message, {
        messageId: fullMsg.key.id,
        additionalNodes: [BIZ_NODE],
      });
    }
    const v = results[0];
    return ctx.sock.sendMessage(ctx.jid, {
      image: { url: v.cover },
      caption: `🎵 ${v.title}\n👤 @${v.author}\n${v.url}\nDownload: .ttdl ${v.url}`,
      contextInfo,
    }, { quoted: ctx.m });
  },
};
