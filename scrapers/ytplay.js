#!/usr/bin/env node
'use strict';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const MAX_DURATION_SEC = 15 * 60;

function fail(message) {
  process.stdout.write(`${JSON.stringify({ ok: false, message })}\n`);
  process.exit(0);
}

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

function runYtDlp(bin, args) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(stdout);
    });
  });
}

async function player(videoId) {
  const outFile = path.join(os.tmpdir(), `ytplay-${videoId}-${Date.now()}.%(ext)s`);
  const args = [
    '-f', 'bestaudio[ext=m4a]/bestaudio',
    '--no-playlist', '--no-warnings', '--print-json',
    '-o', outFile,
    `https://www.youtube.com/watch?v=${videoId}`,
  ];
  let lastErr = null;
  const clients = [null, 'android', 'ios', 'tv', 'web_safari'];
  for (const bin of findYtDlp()) {
   for (const client of clients) {
    try {
      const clientArgs = client
        ? ['--extractor-args', `youtube:player_client=${client}`, '--retries', '3', '--fragment-retries', '3', ...args]
        : ['--retries', '3', '--fragment-retries', '3', ...args];
      const stdout = await runYtDlp(bin, clientArgs);
      const meta = JSON.parse(stdout.trim().split('\n').at(-1));
      const filePath = meta._filename || meta.requested_downloads?.[0]?.filepath;
      if (!filePath || !fs.existsSync(filePath)) throw new Error('File audio tidak ditemukan');
      return {
        title: meta.title,
        channel: meta.channel || meta.uploader || null,
        durationSec: Number(meta.duration) || null,
        thumbnail: meta.thumbnail || null,
        filePath,
        mimeType: filePath.endsWith('.webm') ? 'audio/webm' : 'audio/mp4',
        bitrate: meta.abr ? Math.round(meta.abr * 1000) : null,
        sizeBytes: fs.statSync(filePath).size,
      };
    } catch (err) {
      lastErr = err;
      if (err.code === 'ENOENT') break;
      if (/403|Forbidden|Sign in to confirm|bot/i.test(String(err.stderr || err.message || ''))) continue;
      if (/CERTIFICATE_VERIFY_FAILED|certificate verify failed/i.test(String(err.stderr || ''))) {
        try {
          const stdout = await runYtDlp(bin, ['--no-check-certificates', ...args]);
          const meta = JSON.parse(stdout.trim().split('\n').at(-1));
          const filePath = meta._filename || meta.requested_downloads?.[0]?.filepath;
          if (filePath && fs.existsSync(filePath)) {
            return {
              title: meta.title,
              channel: meta.channel || meta.uploader || null,
              durationSec: Number(meta.duration) || null,
              thumbnail: meta.thumbnail || null,
              filePath,
              mimeType: filePath.endsWith('.webm') ? 'audio/webm' : 'audio/mp4',
              bitrate: meta.abr ? Math.round(meta.abr * 1000) : null,
              sizeBytes: fs.statSync(filePath).size,
            };
          }
        } catch (retryErr) {
          lastErr = retryErr;
        }
      }
      break;
    }
   }
  }
  if (lastErr?.code === 'ENOENT') {
    throw new Error('yt-dlp belum siap, tunggu auto-install selesai lalu coba lagi');
  }
  const detail = String(lastErr?.stderr || lastErr?.message || '').trim().split('\n').at(-1);
  throw new Error(`yt-dlp gagal: ${detail || 'tidak diketahui'}`);
}

async function main() {
  const mode = process.argv[2];
  const query = process.argv.slice(3).join(' ').trim();
  if (!query) return fail('Query kosong');
  const urlMatch = query.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (mode === 'search' && !urlMatch) {
    const results = await search(query);
    if (!results.length) return fail('Tidak ada hasil di bawah 15 menit');
    process.stdout.write(`${JSON.stringify({ ok: true, data: { results } })}\n`);
    return;
  }
  const videoId = urlMatch ? urlMatch[1] : query;
  if (!/^[\w-]{11}$/.test(videoId)) return fail('Video ID tidak valid');
  const info = await player(videoId);
  if (info.durationSec && info.durationSec > MAX_DURATION_SEC) {
    try { fs.unlinkSync(info.filePath); } catch {}
    return fail(`Durasi ${Math.round(info.durationSec / 60)} menit, maksimal 15 menit`);
  }
  process.stdout.write(`${JSON.stringify({
    ok: true,
    data: {
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: info.title,
      channel: info.channel,
      durationSec: info.durationSec,
      thumbnail: info.thumbnail ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      filePath: info.filePath,
      mimeType: info.mimeType,
      bitrate: info.bitrate,
      sizeBytes: info.sizeBytes,
    },
  })}\n`);
}

main().catch((err) => fail(err.message || String(err)));
