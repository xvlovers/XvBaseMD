#!/usr/bin/env node
'use strict';

/*
 * ytplay.js — search + download YouTube (dengan fallback SoundCloud).
 *
 * Mode:
 *   search   <query>      cari video YouTube (scrape HTML, tanpa yt-dlp)
 *   download <videoId>    unduh audio YouTube; kalau kena bot-check IP datacenter
 *                         → cari judul via oEmbed → fallback SoundCloud otomatis
 *   sc       <query>      langsung cari + unduh dari SoundCloud
 *   check                 validasi cookies.txt (dipakai .ytcookies)
 *
 * Cookies dipakai otomatis bila ada (urutan):
 *   1. $YTDLP_COOKIES (path file)
 *   2. data/cookies.txt
 *   3. cookies.txt (root project)
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const MAX_DURATION_SEC = 15 * 60;

const BOT_CHECK_RE = /Sign in to confirm|not a bot|LOGIN_REQUIRED|account.*termination|HTTP Error 403/i;
const CERT_FAIL_RE = /CERTIFICATE_VERIFY_FAILED|certificate verify failed/i;

function fail(message) {
  process.stdout.write(`${JSON.stringify({ ok: false, message })}\n`);
  process.exit(0);
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ─── Cookies ────────────────────────────────────────────────────────────────

function cookieCandidates() {
  return [
    process.env.YTDLP_COOKIES,
    path.join(__dirname, '..', 'data', 'cookies.txt'),
    path.join(__dirname, '..', 'cookies.txt'),
  ].filter(Boolean);
}

function findCookies() {
  for (const file of cookieCandidates()) {
    try { if (fs.existsSync(file)) return file; } catch {}
  }
  return null;
}

// ─── Util ───────────────────────────────────────────────────────────────────

function parseDuration(text) {
  if (!text) return null;
  const parts = String(text).split(/[:.]/).map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function textOf(node) {
  if (!node) return '';
  if (node.simpleText) return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r) => r.text).join('');
  return '';
}

function mimeOf(file) {
  if (/\.webm$/i.test(file)) return 'audio/webm';
  if (/\.opus$/i.test(file)) return 'audio/ogg';
  if (/\.mp3$/i.test(file)) return 'audio/mpeg';
  return 'audio/mp4';
}

function words(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['the', 'and', 'of', 'a', 'official', 'video', 'lyric', 'lyrics', 'audio'].includes(w));
}

function titleMatch(a, b) {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.min(A.size, B.size);
}

// ─── yt-dlp runner ──────────────────────────────────────────────────────────

function findYtDlp() {
  const candidates = [
    process.env.YTDLP_PATH,
    path.join(__dirname, '..', 'data', 'bin', 'yt-dlp'),
    'yt-dlp',
    path.join(os.homedir(), '.local', 'bin', 'yt-dlp'),
    process.env.PREFIX ? path.join(process.env.PREFIX, 'bin', 'yt-dlp') : null,
  ].filter(Boolean);
  return candidates;
}

function runYtDlp(bin, args, timeout = 120_000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(stdout);
    });
  });
}

async function selfInstall() {
  const dest = path.join(__dirname, '..', 'data', 'bin', 'yt-dlp');
  const assets = process.arch === 'arm64' || process.arch === 'arm'
    ? ['yt-dlp_musllinux_aarch64', 'yt-dlp_linux_aarch64']
    : ['yt-dlp_musllinux', 'yt-dlp_linux'];
  for (const asset of assets) {
    try {
      const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, {
        headers: { 'user-agent': 'XvBot' },
        signal: AbortSignal.timeout(120_000),
        redirect: 'follow',
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100_000) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      fs.chmodSync(dest, 0o755);
      await runYtDlp(dest, ['--version']);
      return dest;
    } catch {}
  }
  return null;
}

async function resolveBins() {
  const bins = [];
  for (const bin of findYtDlp()) {
    try { await runYtDlp(bin, ['--version'], 20_000); bins.push(bin); } catch {}
  }
  if (!bins.length) {
    const installed = await selfInstall();
    if (installed) bins.push(installed);
    else throw new Error('yt-dlp tidak ditemukan / tidak bisa di-install');
  }
  return bins;
}

function parseOutput(stdout) {
  const lines = String(stdout).split('\n').map((l) => l.trim()).filter(Boolean);
  let meta = null;
  let filePath = null;
  for (const line of lines) {
    if (line.startsWith('{')) {
      try { meta = JSON.parse(line); } catch {}
    } else if (!filePath) {
      filePath = line;
    }
  }
  return { meta, filePath };
}

function buildResult(meta, filePath) {
  const ext = path.extname(filePath || '') || '';
  return {
    title: meta.title || meta.uploader || 'audio',
    channel: meta.channel || meta.uploader || meta.playlist_uploader || null,
    durationSec: Number(meta.duration) || null,
    thumbnail: meta.thumbnail || null,
    filePath,
    mimeType: mimeOf(filePath || meta.ext || ''),
    ext: ext.replace('.', ''),
    bitrate: meta.abr ? Math.round(meta.abr * 1000) : null,
    sizeBytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : null,
    url: meta.webpage_url || meta.original_url || null,
  };
}

// ─── YouTube search (scrape HTML) ───────────────────────────────────────────

function collectVideos(obj, out, seen) {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
  seen.add(obj);
  const v = obj.videoRenderer;
  if (v?.videoId) {
    out.push({
      videoId: v.videoId,
      title: textOf(v.title),
      channel: textOf(v.ownerText) || textOf(v.longBylineText),
      durationText: textOf(v.lengthText),
      durationSec: parseDuration(textOf(v.lengthText)),
      thumbnail: v.thumbnail?.thumbnails?.at(-1)?.url || null,
    });
  }
  for (const value of Object.values(obj)) collectVideos(value, out, seen);
}

async function search(query) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=id`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`YouTube search HTTP ${res.status}`);
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/s);
  if (!match) throw new Error('Data pencarian YouTube tidak ditemukan');
  const videos = [];
  collectVideos(JSON.parse(match[1]), videos, new Set());
  const unique = [...new Map(videos.map((v) => [v.videoId, v])).values()];
  if (!unique.length) throw new Error('Tidak ada hasil untuk query itu');
  return unique.filter((v) => !v.durationSec || v.durationSec <= MAX_DURATION_SEC).slice(0, 10);
}

// ─── YouTube download (yt-dlp, rotasi client) ────────────────────────────────

async function ytDownload(videoId) {
  const cookiesFile = findCookies();
  const cookieArgs = cookiesFile ? ['--cookies', cookiesFile] : [];
  const outFile = path.join(os.tmpdir(), `ytplay-${videoId}-${Date.now()}.%(ext)s`);
  const base = [
    ...cookieArgs,
    '-f', 'bestaudio[ext=m4a]/bestaudio',
    '--no-playlist', '--no-warnings',
    '--print-json', '--print', 'after_move:%(filepath)s',
    '-o', outFile,
    `https://www.youtube.com/watch?v=${videoId}`,
  ];
  const clients = [null, 'web_safari', 'tv', 'mweb', 'android_vr', 'ios', 'web_embedded', 'android', 'web_music'];

  const bins = await resolveBins();
  let lastErr = null;
  let botStreak = 0;

  for (const bin of bins) {
    for (const client of clients) {
      const args = ['--retries', '3', '--fragment-retries', '3'];
      if (client) args.push('--extractor-args', `youtube:player_client=${client}`);
      args.push(...base);
      try {
        const { meta, filePath } = parseOutput(await runYtDlp(bin, args));
        if (!filePath || !fs.existsSync(filePath)) throw new Error('File audio tidak ditemukan');
        return { ...buildResult(meta, filePath), source: 'youtube' };
      } catch (err) {
        lastErr = err;
        if (err.code === 'ENOENT') throw new Error(`yt-dlp tidak jalan: ${err.message}`);
        const text = String(err.stderr || err.message || '');
        if (CERT_FAIL_RE.test(text)) {
          try {
            const out = await runYtDlp(bin, ['--no-check-certificates', ...args]);
            const { meta, filePath } = parseOutput(out);
            if (filePath && fs.existsSync(filePath)) {
              return { ...buildResult(meta, filePath), source: 'youtube' };
            }
          } catch (retryErr) { lastErr = retryErr; }
          continue;
        }
        if (BOT_CHECK_RE.test(text)) {
          botStreak++;
          // IP diblokir untuk semua client — lanjut cuma buang waktu.
          if (botStreak >= 4) break;
          continue;
        }
        botStreak = 0;
        continue;
      }
    }
    if (botStreak >= 4) break;
  }

  if (botStreak > 0) {
    const e = new Error('bot_check');
    e.isBot = true;
    e.detail = String(lastErr?.stderr || lastErr?.message || '').trim().split('\n').at(-1);
    throw e;
  }
  throw new Error(`yt-dlp gagal: ${String(lastErr?.stderr || lastErr?.message || '').trim().split('\n').at(-1) || 'tidak diketahui'}`);
}

// ─── oEmbed (judul video tanpa login) ───────────────────────────────────────

async function oembedInfo(videoId) {
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
    const res = await fetch(url, {
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const j = await res.json().catch(() => null);
    if (!j?.title) return null;
    return { title: String(j.title), author: j.author_name ? String(j.author_name) : null };
  } catch {
    return null;
  }
}

// ─── SoundCloud ─────────────────────────────────────────────────────────────

async function scDownload(query) {
  const outFile = path.join(os.tmpdir(), `scplay-${Date.now()}.%(ext)s`);
  const base = [
    '-f', 'bestaudio/best',
    '--no-warnings',
    '--print-json', '--print', 'after_move:%(filepath)s',
    '-o', outFile,
    `scsearch1:${query}`,
  ];
  const bins = await resolveBins();
  let lastErr = null;
  for (const bin of bins) {
    try {
      const { meta, filePath } = parseOutput(await runYtDlp(bin, base, 180_000));
      if (!filePath || !fs.existsSync(filePath)) throw new Error('File audio tidak ditemukan');
      return { ...buildResult(meta, filePath), source: 'soundcloud' };
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`SoundCloud gagal: ${String(lastErr?.stderr || lastErr?.message || '').trim().split('\n').at(-1) || 'tidak diketahui'}`);
}

// ─── Mode: check (validasi cookies) ──────────────────────────────────────────

const CHECK_VIDEO = 'jNQXAC9IVRw'; // "Me at the zoo" — video pertama YouTube, selalu ada.

async function checkCookies() {
  const cookiesFile = findCookies();
  if (!cookiesFile) {
    return {
      ok: false,
      message:
        'cookies.txt belum ada.\n\n' +
        'Cara pasang:\n' +
        '1. Di PC, login youtube.com di Chrome/Firefox\n' +
        '2. Pasang ekstensi "Get cookies.txt LOCALLY"\n' +
        '3. Buka youtube.com → ekspor cookies.txt\n' +
        '4. Kirim file-nya ke bot dengan caption .ytcookies',
    };
  }
  let stats = null;
  try {
    const text = fs.readFileSync(cookiesFile, 'utf8');
    const ytLines = text.split('\n').filter((l) => l.includes('youtube.com') && l.includes('\t'));
    stats = { lines: ytLines.length, size: Buffer.byteLength(text) };
    if (!ytLines.length) {
      return { ok: false, message: 'File ada tapi tidak berisi entri youtube.com. Ekspor ulang dari browser yang sudah login.' };
    }
  } catch {
    return { ok: false, message: `File cookies tidak terbaca: ${cookiesFile}` };
  }

  const bins = await resolveBins();
  for (const bin of bins) {
    try {
      const out = await runYtDlp(bin, [
        '--cookies', cookiesFile, '--simulate', '--no-warnings',
        '--print', '%(title)s|%(channel)s', `https://www.youtube.com/watch?v=${CHECK_VIDEO}`,
      ], 60_000);
      const [title, channel] = String(out).trim().split('|');
      return {
        ok: true,
        data: {
          file: cookiesFile,
          entries: stats.lines,
          sizeBytes: stats.size,
          testTitle: title || null,
          testChannel: channel || null,
        },
      };
    } catch (err) {
      const text = String(err.stderr || err.message || '');
      if (BOT_CHECK_RE.test(text)) {
        return {
          ok: false,
          message:
            'Cookies terpasang tapi masih ditolak YouTube (bot-check).\n' +
            'Kemungkinan akun/IP ditandai. Coba ekspor ulang dari browser lain, ' +
            'atau sementara pakai .playsc <judul> (SoundCloud).',
        };
      }
    }
  }
  return { ok: false, message: 'yt-dlp tidak bisa dijalankan untuk validasi.' };
}

// ─── Main ───────────────────────────────────────────────────────────────────

const COOKIES_HINT =
  'YouTube minta cookies untuk IP server ini.\n' +
  'Ketik .ytcookies untuk cara pasang (bisa langsung kirim file-nya ke bot), ' +
  'atau pakai .playsc <judul> untuk cari via SoundCloud.';

async function downloadWithFallback(videoId) {
  try {
    return await ytDownload(videoId);
  } catch (err) {
    if (!err.isBot) throw err;

    // Bot-check IP datacenter → coba SoundCloud dengan judul yang sama.
    const oe = await oembedInfo(videoId);
    if (oe) {
      try {
        const sc = await scDownload(oe.title);
        const score = titleMatch(oe.title, sc.title);
        if (score >= 0.5) {
          return {
            ...sc,
            youtube: { videoId, title: oe.title, author: oe.author },
            note: 'YouTube kena bot-check — diputar via SoundCloud.',
          };
        }
      } catch {}
    }
    const e = new Error(COOKIES_HINT);
    e.isBot = true;
    throw e;
  }
}

async function main() {
  const mode = process.argv[2];
  const query = process.argv.slice(3).join(' ').trim();
  if (!query && mode !== 'check') return fail('Query kosong');

  if (mode === 'check') {
    const res = await checkCookies();
    process.stdout.write(`${JSON.stringify(res)}\n`);
    return;
  }

  const urlMatch = query.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);

  if (mode === 'search' && !urlMatch) {
    const results = await search(query);
    if (!results.length) return fail('Tidak ada hasil di bawah 15 menit');
    process.stdout.write(`${JSON.stringify({ ok: true, data: { results } })}\n`);
    return;
  }

  if (mode === 'sc') {
    const info = await scDownload(query);
    if (info.durationSec && info.durationSec > MAX_DURATION_SEC) {
      try { fs.unlinkSync(info.filePath); } catch {}
      return fail(`Durasi ${Math.round(info.durationSec / 60)} menit, maksimal 15 menit`);
    }
    process.stdout.write(`${JSON.stringify({ ok: true, data: { ...info, note: 'via SoundCloud' } })}\n`);
    return;
  }

  const videoId = urlMatch ? urlMatch[1] : query;
  if (!/^[\w-]{11}$/.test(videoId)) return fail('Video ID tidak valid');

  const info = await downloadWithFallback(videoId);
  if (info.durationSec && info.durationSec > MAX_DURATION_SEC) {
    try { fs.unlinkSync(info.filePath); } catch {}
    return fail(`Durasi ${Math.round(info.durationSec / 60)} menit, maksimal 15 menit`);
  }

  process.stdout.write(`${JSON.stringify({
    ok: true,
    data: {
      videoId,
      url: info.url || `https://www.youtube.com/watch?v=${videoId}`,
      title: info.title,
      channel: info.channel,
      durationSec: info.durationSec,
      thumbnail: info.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      filePath: info.filePath,
      mimeType: info.mimeType,
      bitrate: info.bitrate,
      sizeBytes: info.sizeBytes,
      source: info.source,
      ...(info.youtube ? { youtube: info.youtube } : {}),
      ...(info.note ? { note: info.note } : {}),
    },
  })}\n`);
}

main().catch((err) => fail(err.isBot ? `${err.message}` : (err.message || String(err))));
