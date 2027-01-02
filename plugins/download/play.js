import fs from 'node:fs';
import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
} from '@whiskeysockets/baileys';
import { runScraper, scraperReady } from '../../src/engines/scraper.js';
import { buildVCardContext } from '../../src/ui/vcard.js';

function fmtDuration(sec) {
  if (!sec) return '-';
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function bizNode() {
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

async function sendResults(ctx, query, results) {
  const top = results[0];
  const prefix = ctx.config.prefix;
  const lines = results.map((v, i) =>
    `${i + 1}. *${v.title}*\n   👤 ${v.channel || '-'} · ⏱ ${fmtDuration(v.durationSec)}`);
  const bodyText =
    `🎵 *Hasil pencarian:* ${query}\n\n${lines.join('\n\n')}\n\nPilih lagu dari tombol di bawah.`;
  const rows = results.map((v, i) => ({
    header: '',
    title: `${i + 1}. ${String(v.title).slice(0, 60)}`,
    description: `${v.channel || '-'} · ${fmtDuration(v.durationSec)}`,
    id: `${prefix}playdl ${v.videoId}`,
  }));
  const buttons = [
    {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: '🎧 Pilih Lagu',
        icon: 'DOCUMENT',
        sections: [{ title: '🎵 Hasil Pencarian', highlight_label: '', rows }],
      }),
    },
    {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({
        display_text: '▶️ Play Teratas',
        id: `${prefix}playdl ${top.videoId}`,
        icon: 'DEFAULT',
      }),
    },
    {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: '▶️ YouTube',
        url: `https://www.youtube.com/watch?v=${top.videoId}`,
        webview_interaction: true,
      }),
    },
  ];
  try {
    const media = await prepareWAMessageMedia(
      { image: { url: top.thumbnail } },
      { upload: ctx.sock.waUploadToServer },
    );
    const content = {
      interactiveMessage: {
        header: { hasMediaAttachment: true, imageMessage: media.imageMessage },
        body: { text: bodyText },
        footer: { text: `© ${ctx.config.botName} · ${results.length} hasil` },
        nativeFlowMessage: {
          buttons,
          messageParamsJson: JSON.stringify({
            bottom_sheet: {
              in_thread_buttons_limit: 1,
              divider_indices: [0, 1],
              list_title: 'Pilih Lagu',
              button_title: 'Pilih Lagu',
            },
          }),
          messageVersion: 1,
        },
        contextInfo: buildVCardContext(ctx.m),
      },
    };
    const fullMsg = generateWAMessageFromContent(ctx.jid, content, {});
    await ctx.sock.relayMessage(ctx.jid, fullMsg.message, {
      messageId: fullMsg.key.id,
      additionalNodes: [bizNode()],
    });
  } catch (err) {
    console.error('[PLAY] interactive err:', err.message || err);
    await ctx.sock.sendMessage(ctx.jid, {
      image: { url: top.thumbnail },
      caption: `${bodyText}\n\nKetik ${prefix}playdl <nomor hasil> tidak tersedia, pakai tombol di WhatsApp terbaru.`,
    }, { quoted: ctx.m }).catch(() => ctx.reply(bodyText));
  }
}

async function downloadAndSend(ctx, videoId) {
  await ctx.reply('⏳ Mengunduh audio...');
  const res = await runScraper('ytplay.js', ['download', videoId], { useCache: false });
  const v = res.data?.data || res.data;
  if (!res.ok || !v?.filePath) {
    return ctx.reply(`❌ ${res.message || 'Gagal mengunduh lagu'}`);
  }
  const via = v.source === 'soundcloud' ? ' · via SoundCloud' : '';
  const caption =
    `🎵 *${v.title || 'Lagu'}*\n` +
    (v.channel ? `👤 ${v.channel}\n` : '') +
    `⏱ ${fmtDuration(v.durationSec)}` +
    (v.bitrate ? ` · ${Math.round(v.bitrate / 1000)} kbps` : '') +
    `${via}\n🔗 ${v.url}`;
  try {
    if (v.thumbnail) {
      await ctx.sock.sendMessage(ctx.jid, {
        image: { url: v.thumbnail },
        caption,
      }, { quoted: ctx.m });
    }
  } catch {}
  try {
    const audioBuffer = fs.readFileSync(v.filePath);
    if (!audioBuffer.length) throw new Error('audio kosong');
    const ext = (v.ext || (v.mimeType === 'audio/mpeg' ? 'mp3' : 'm4a')).replace(/\W/g, '');
    await ctx.sock.sendMessage(ctx.jid, {
      audio: audioBuffer,
      mimetype: v.mimeType || 'audio/mp4',
      ptt: false,
      fileName: `${(v.title || 'lagu').replace(/[^\w\- ]/g, '').slice(0, 60)}.${ext}`,
    }, { quoted: ctx.m });
  } catch (err) {
    console.error('[PLAY] audio send error:', err);
    await ctx.reply(`❌ Gagal kirim audio: ${err.message}`);
  } finally {
    try { fs.unlinkSync(v.filePath); } catch {}
  }
}

async function downloadScResult(ctx, v) {
  const caption =
    `🎵 *${v.title || 'Lagu'}*\n` +
    (v.channel ? `👤 ${v.channel}\n` : '') +
    `⏱ ${fmtDuration(v.durationSec)}` +
    (v.bitrate ? ` · ${Math.round(v.bitrate / 1000)} kbps` : '') +
    ` · via SoundCloud\n🔗 ${v.url || ''}`;
  try {
    if (v.thumbnail) {
      await ctx.sock.sendMessage(ctx.jid, {
        image: { url: v.thumbnail },
        caption,
      }, { quoted: ctx.m });
    }
  } catch {}
  try {
    const audioBuffer = fs.readFileSync(v.filePath);
    if (!audioBuffer.length) throw new Error('audio kosong');
    const ext = (v.ext || (v.mimeType === 'audio/mpeg' ? 'mp3' : 'm4a')).replace(/\W/g, '');
    await ctx.sock.sendMessage(ctx.jid, {
      audio: audioBuffer,
      mimetype: v.mimeType || 'audio/mp4',
      ptt: false,
      fileName: `${(v.title || 'lagu').replace(/[^\w\- ]/g, '').slice(0, 60)}.${ext}`,
    }, { quoted: ctx.m });
  } catch (err) {
    console.error('[PLAYSC] audio send error:', err);
    await ctx.reply(`❌ Gagal kirim audio: ${err.message}`);
  } finally {
    try { fs.unlinkSync(v.filePath); } catch {}
  }
}

export default {
  name: 'play',
  command: ['play', 'ytplay', 'lagu', 'playdl', 'playsc', 'sc'],
  run: async (ctx) => {
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');
    const query = ctx.args.trim();
    if (ctx.command === 'playdl') {
      if (!/^[\w-]{11}$/.test(query)) return ctx.reply('❌ Pilihan lagu tidak valid');
      return downloadAndSend(ctx, query);
    }
    if (ctx.command === 'playsc' || ctx.command === 'sc') {
      if (!query) return ctx.reply('❌ Usage: .playsc <judul lagu>');
      await ctx.reply(`🔎 Mencari *${query}* di SoundCloud...`);
      const res = await runScraper('ytplay.js', ['sc', query], { useCache: false });
      const v = res.data?.data || res.data;
      if (!res.ok || !v?.filePath) {
        return ctx.reply(`❌ ${res.message || 'Lagu tidak ditemukan di SoundCloud'}`);
      }
      return downloadScResult(ctx, v);
    }
    if (!query) return ctx.reply('❌ Usage: .play <judul lagu / url youtube>');
    const urlMatch = query.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
    if (urlMatch) return downloadAndSend(ctx, urlMatch[1]);
    await ctx.reply(`🔎 Mencari *${query}*...`);
    const res = await runScraper('ytplay.js', ['search', query], { useCache: false });
    const data = res.data?.data || res.data;
    if (!res.ok || !data?.results?.length) {
      return ctx.reply(`❌ ${res.message || 'Lagu tidak ditemukan'}`);
    }
    await sendResults(ctx, query, data.results);
  },
};
