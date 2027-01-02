import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadContentFromMessage, toBuffer } from '@whiskeysockets/baileys';
import { runScraper } from '../../src/engines/scraper.js';
import { getContextInfo } from '../../src/identity/identity.js';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COOKIE_FILE = path.join(rootDir, 'data', 'cookies.txt');

function pickDocument(m) {
  return m?.message?.documentMessage ||
    getContextInfo(m)?.quotedMessage?.documentMessage ||
    null;
}

function validateCookiesText(text) {
  if (!text || text.length < 200) {
    return { ok: false, reason: 'File terlalu kecil / bukan file cookies YouTube.' };
  }
  const lines = text.split(/\r?\n/).filter((l) => l.includes('youtube.com') && l.includes('\t'));
  if (!lines.length) {
    return {
      ok: false,
      reason: 'Tidak ada entri youtube.com di file. Pastikan ekspor dari browser yang sudah login youtube.com.',
    };
  }
  return { ok: true, entries: lines.length };
}

function fileAgeMs(file) {
  try { return Date.now() - fs.statSync(file).mtimeMs; } catch { return null; }
}

function fmtAge(ms) {
  if (ms == null) return '-';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return `${Math.floor(ms / 60_000)} menit lalu`;
  if (h < 48) return `${h} jam lalu`;
  return `${Math.floor(h / 24)} hari lalu`;
}

async function runCheck() {
  return runScraper('ytplay.js', ['check'], { useCache: false, timeout: 70_000 });
}

function statusText(hasCookies) {
  const lines = ['🍪 *YouTube Cookies*', ''];
  if (!hasCookies) {
    lines.push(
      'Status: ○ belum terpasang',
      '',
      'YouTube minta cookies untuk IP server. Cara pasang:',
      '1. Di PC, login *youtube.com* di Chrome/Firefox',
      '2. Pasang ekstensi *Get cookies.txt LOCALLY*',
      '3. Buka youtube.com → ekspor cookies (Netscape format)',
      '4. Kirim file-nya ke bot dengan caption *.ytcookies*',
      '',
      'Tanpa cookies, .play otomatis fallback ke SoundCloud.',
      'Atau cari langsung: .playsc <judul lagu>',
    );
  } else {
    const size = fs.statSync(COOKIE_FILE).size;
    lines.push(
      'Status: ● terpasang',
      `File: data/cookies.txt (${Math.round(size / 1024)} KB)`,
      `Diunduh: ${fmtAge(fileAgeMs(COOKIE_FILE))}`,
      '',
      '*.ytcookies cek* — validasi (jalankan yt-dlp)',
      '*.ytcookies hapus* — hapus cookies',
    );
  }
  return lines.join('\n');
}

export default {
  name: 'ytcookies',
  command: ['ytcookies'],
  owner: true,
  run: async (ctx) => {
    const arg = ctx.args.trim().toLowerCase();

    // .ytcookies hapus
    if (arg === 'hapus' || arg === 'del' || arg === 'delete') {
      if (!fs.existsSync(COOKIE_FILE)) return ctx.reply('❌ Belum ada cookies yang terpasang.');
      try { fs.unlinkSync(COOKIE_FILE); } catch (err) {
        return ctx.reply(`❌ Gagal hapus: ${err.message}`);
      }
      return ctx.reply('✅ Cookies dihapus. .play akan pakai jalur fallback SoundCloud.');
    }

    // .ytcookies cek — validasi dengan yt-dlp
    if (arg === 'cek' || arg === 'check' || arg === 'test') {
      if (!fs.existsSync(COOKIE_FILE) && !process.env.YTDLP_COOKIES) {
        return ctx.reply(statusText(false));
      }
      await ctx.reply('⏳ Memvalidasi cookies dengan yt-dlp...');
      const res = await runCheck();
      if (res.ok) {
        const d = res.data || {};
        return ctx.reply(
          '✅ *Cookies valid!*\n' +
          `Test: ${d.testTitle || 'OK'}${d.testChannel ? ` — ${d.testChannel}` : ''}\n` +
          `Entri youtube.com: ${d.entries ?? '?'}`,
        );
      }
      return ctx.reply(`❌ ${res.message || 'Validasi gagal'}`);
    }

    // Kirim/reply dokumen cookies.txt
    const doc = pickDocument(ctx.m);
    if (doc) {
      const fileName = String(doc.fileName || '').toLowerCase();
      if (fileName && !/\.(txt|cookies)$/.test(fileName)) {
        return ctx.reply('❌ Kirim file cookies.txt (Netscape format), bukan file lain.');
      }
      let buf;
      try {
        const stream = await downloadContentFromMessage(doc, 'document');
        buf = await toBuffer(stream);
      } catch (err) {
        return ctx.reply(`❌ Gagal unduh file: ${err.message}`);
      }
      const text = buf.toString('utf8');
      const check = validateCookiesText(text);
      if (!check.ok) return ctx.reply(`❌ ${check.reason}`);

      try {
        fs.mkdirSync(path.dirname(COOKIE_FILE), { recursive: true });
        fs.writeFileSync(COOKIE_FILE, text);
      } catch (err) {
        return ctx.reply(`❌ Gagal simpan: ${err.message}`);
      }

      await ctx.reply(`✅ cookies.txt tersimpan (${check.entries} entri youtube.com).\n⏳ Memvalidasi...`);
      const res = await runCheck();
      if (res.ok) {
        const d = res.data || {};
        return ctx.reply(
          '✅ *Cookies valid & siap dipakai!*\n' +
          `Test: ${d.testTitle || 'OK'}${d.testChannel ? ` — ${d.testChannel}` : ''}\n` +
          'Sekarang .play bisa unduh langsung dari YouTube.',
        );
      }
      // Simpan tapi belum valid — tetap disimpan, mungkin cuma butuh video tertentu.
      return ctx.reply(
        `⚠️ Tersimpan, tapi validasi gagal:\n${res.message || '-'}\n\n` +
        'Bisa jadi cookies dari akun yang belum pernah buka YouTube, atau IP lagi parah. Coba .play — kalau masih gagal, ekspor ulang dari browser lain.',
      );
    }

    // .ytcookies (tanpa argumen) — status
    return ctx.reply(statusText(fs.existsSync(COOKIE_FILE)));
  },
};
