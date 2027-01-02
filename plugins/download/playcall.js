import { generateWAMessageFromContent } from '@whiskeysockets/baileys';
import { runScraper, scraperReady } from '../../src/engines/scraper.js';
import { buildVCardContext } from '../../src/ui/vcard.js';
import {
  getCallManager,
  getCallSession,
  listCallSessions,
  pauseCall,
  playInCall,
  resumeCall,
  setCallVolume,
  skipCall,
  stopCall,
} from '../../src/engines/call.js';
import { getSenderJid } from '../../src/identity/identity.js';

const recentMissed = new Map();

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

async function sendCallPanel(ctx, bodyText) {
  const prefix = ctx.config.prefix;
  const btn = (display_text, id) => ({
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text, id, icon: 'DEFAULT' }),
  });
  try {
    const content = {
      interactiveMessage: {
        header: { hasMediaAttachment: false },
        body: { text: bodyText },
        footer: { text: `© ${ctx.config.botName} · playcall` },
        nativeFlowMessage: {
          buttons: [
            btn('⏸ Pause', `${prefix}pausecall`),
            btn('▶️ Resume', `${prefix}resumecall`),
            btn('⏭ Skip', `${prefix}skipcall`),
            btn('📋 Antrean', `${prefix}queuecall`),
            btn('📞 Stop Call', `${prefix}stopcall`),
          ],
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
  } catch {
    await ctx.reply(bodyText);
  }
}

function makeIncomingHandler(sock, db) {
  return async (offer) => {
    try {
      const cfg = db.getAnticall();
      if (!cfg.enabled) return;
      const caller = offer.callerPn || offer.caller;
      await offer.reject().catch(() => {});
      if (!caller || caller.endsWith('@g.us')) return;
      const last = recentMissed.get(caller) || 0;
      if (Date.now() - last < 60_000) return;
      recentMissed.set(caller, Date.now());
      const text = cfg.message ||
        '📞 Maaf, bot tidak menerima panggilan. Silakan chat saja ya.';
      await sock.sendMessage(caller, { text }).catch(() => {});
    } catch (err) {
      console.error('[ANTICALL]', err.message || err);
    }
  };
}

async function warmup({ sock, db }) {
  await getCallManager(sock, makeIncomingHandler(sock, db));
}

function fmtUptime(ms) {
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}m ${s}d` : `${s}d`;
}

export default {
  name: 'playcall',
  command: [
    'playcall', 'sesi', 'stopcall', 'pausecall', 'resumecall',
    'skipcall', 'queuecall', 'volcall', 'anticall',
  ],
  warmup,
  run: async (ctx) => {
    const cmd = ctx.command;
    const arg = ctx.args.trim();
    const session = getCallSession(ctx.jid);

    if (cmd === 'sesi') {
      const all = listCallSessions();
      if (!all.length) return ctx.reply('📞 Tidak ada sesi call aktif.');
      const lines = all.map((s, i) =>
        `${i + 1}. ${s.jid.endsWith('@g.us') ? '👥 Grup' : '👤 DM'} · ${s.status}` +
        `${s.paused ? ' · ⏸ pause' : ''} · ⏱ ${fmtUptime(Date.now() - s.startedAt)}\n` +
        `   🎵 ${s.title || '-'}` +
        (s.queue.length ? `\n   📋 Antrean: ${s.queue.join(', ')}` : ''));
      return ctx.reply(`📞 *Sesi Call Aktif (${all.length})*\n\n${lines.join('\n\n')}`);
    }

    if (cmd === 'stopcall') {
      if (!session) return ctx.reply('❌ Tidak ada sesi call di chat ini.');
      await stopCall(ctx.jid);
      return ctx.reply('📞 Call dihentikan.');
    }
    if (cmd === 'pausecall') {
      return ctx.reply(pauseCall(ctx.jid) ? '⏸ Lagu di-pause.' : '❌ Tidak ada lagu yang bisa di-pause.');
    }
    if (cmd === 'resumecall') {
      return ctx.reply(resumeCall(ctx.jid) ? '▶️ Lagu dilanjutkan.' : '❌ Tidak ada lagu yang ter-pause.');
    }
    if (cmd === 'skipcall') {
      return ctx.reply(await skipCall(ctx.jid) ? '⏭ Lagu dilewati.' : '❌ Tidak ada lagu yang diputar.');
    }
    if (cmd === 'queuecall') {
      if (!session) return ctx.reply('❌ Tidak ada sesi call di chat ini.');
      const lines = [`🎵 Sekarang: ${session.now?.title || '-'}`];
      session.queue.forEach((q, i) => lines.push(`${i + 1}. ${q.title}`));
      return ctx.reply(`📋 *Antrean Call*\n\n${lines.join('\n')}`);
    }
    if (cmd === 'volcall') {
      const num = Number(arg);
      if (!Number.isFinite(num) || num < 0 || num > 200) {
        return ctx.reply('❌ Usage: .volcall <0-200>');
      }
      return ctx.reply(setCallVolume(ctx.jid, num / 100)
        ? `🔊 Volume call ${num}%`
        : '❌ Tidak ada sesi call di chat ini.');
    }
    if (cmd === 'anticall') {
      if (!ctx.isOwnerUser) return ctx.reply('❌ Khusus owner.');
      const cfg = ctx.db.getAnticall();
      if (arg === 'on' || arg === 'off') {
        ctx.db.setAnticall({ enabled: arg === 'on' });
        await getCallManager(ctx.sock, makeIncomingHandler(ctx.sock, ctx.db));
        return ctx.reply(`📞 *Anticall*: ${arg === 'on' ? '● on' : '○ off'}` +
          (arg === 'on' ? '\nPanggilan masuk otomatis ditolak + dikirim pesan.' : ''));
      }
      if (arg.startsWith('pesan ')) {
        ctx.db.setAnticall({ message: arg.slice(6).trim() });
        return ctx.reply('✅ Pesan anticall diperbarui.');
      }
      return ctx.reply(
        `📞 *Anticall*\nStatus: ${cfg.enabled ? '● on' : '○ off'}\n` +
        `Pesan: ${cfg.message || '(default)'}\n\n` +
        `.anticall on/off\n.anticall pesan <teks>`,
      );
    }

    const isGroupChat = ctx.jid.endsWith('@g.us');
    const privileged = ctx.isOwnerUser || ctx.db.hasAccess?.(ctx.candidates);
    if (!isGroupChat && !privileged) {
      return ctx.reply('❌ Playcall untuk member biasa hanya bisa di grup. Di DM khusus owner/member akses.');
    }
    if (!scraperReady()) return ctx.reply('❌ Folder scrapers belum ada.');
    if (!arg) {
      return ctx.reply(
        '❌ Usage: .playcall <judul lagu / url youtube>\n\n' +
        'Di grup: bot buka voice chat lalu putar lagu.\n' +
        'Di DM: bot menelepon kamu lalu putar lagu.\n' +
        'Kontrol: .sesi .stopcall .pausecall .resumecall .skipcall .queuecall .volcall',
      );
    }
    await ctx.reply(`🔎 Mencari *${arg}*...`);
    const urlMatch = arg.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
    let videoId = urlMatch?.[1];
    if (!videoId) {
      const search = await runScraper('ytplay.js', ['search', arg], { useCache: false });
      const data = search.data?.data || search.data;
      if (!search.ok || !data?.results?.length) {
        return ctx.reply(`❌ ${search.message || 'Lagu tidak ditemukan'}`);
      }
      videoId = data.results[0].videoId;
    }
    const res = await runScraper('ytplay.js', ['download', videoId], { useCache: false });
    const v = res.data?.data || res.data;
    if (!res.ok || !v?.filePath) {
      return ctx.reply(`❌ ${res.message || 'Gagal mengunduh lagu'}`);
    }
    const playTitle = v.source === 'soundcloud'
      ? `${v.title || arg} · via SoundCloud`
      : (v.title || arg);
    try {
      const isGroup = ctx.jid.endsWith('@g.us');
      const result = await playInCall({
        sock: ctx.sock,
        jid: ctx.jid,
        targetJid: (() => {
          const phone = (ctx.candidates || []).find((c) => /^\d{8,15}$/.test(String(c)));
          return phone ? `${phone}@s.whatsapp.net` : getSenderJid(ctx.m);
        })(),
        isGroup,
        filePath: v.filePath,
        title: playTitle,
        onIncoming: makeIncomingHandler(ctx.sock, ctx.db),
        onTrack: (title) => {
          sendCallPanel(ctx, `🎵 *Sedang diputar di call*\n${title}`).catch(() => {});
        },
        onIdle: () => {
          sendCallPanel(ctx,
            '🎵 Lagu habis. Call tetap tersambung, bot menunggu...\n' +
            `Ketik ${ctx.config.prefix}playcall <judul> untuk putar lagu berikutnya, ` +
            'atau tekan Stop Call. Call otomatis berakhir setelah 10 menit idle.').catch(() => {});
        },
      });
      if (result.queued) {
        return sendCallPanel(ctx, `📋 Masuk antrean call posisi ${result.position}: *${result.title}*`);
      }
      return sendCallPanel(ctx,
        `📞 ${isGroup ? 'Voice chat dibuka' : 'Menelepon kamu'}...\n🎵 *${result.title}*\n` +
        'Angkat/join call-nya ya. Kontrol bisa pakai tombol di bawah.');

    } catch (err) {
      console.error('[PLAYCALL]', err);
      return ctx.reply(`❌ Gagal playcall: ${err.message}`);
    }
  },
};
