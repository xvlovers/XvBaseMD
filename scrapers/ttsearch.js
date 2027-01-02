#!/usr/bin/env node
'use strict';

/*
 * ttsearch.js — cari video TikTok lewat TikWM.
 *
 * Kenapa diganti: endpoint /api/feed/search sudah permanen diblokir Cloudflare
 * (403 "Just a moment..."), dan request beruntun tanpa jeda memicu rate-limit
 * TikWM ("Free Api Limit") yang muncul sebagai "Tidak ada hasil".
 *
 * Strategi sekarang:
 *   1. feed/search dicoba sekali (opportunistic, kalau suatu saat dibuka lagi)
 *   2. jalur utama: challenge/search → challenge/posts (masih terbuka)
 *      - auto-spacing minimal 1.1 detik antar request ke TikWM
 *      - retry dengan backoff saat rate-limit
 *   3. query multi-kata dicoba per-kata (challenge search butuh 1 hashtag)
 *   4. blokir Cloudflare dideteksi dan dilaporkan jelas, bukan "tidak ada hasil"
 */

const query = process.argv.slice(2).join(' ').trim();
if (!query) {
  process.stdout.write(`${JSON.stringify({ ok: false, error: 'Query kosong' })}\n`);
  process.exit(0);
}

const BASE = 'https://www.tikwm.com';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mapVideo(v) {
  return {
    id: v.video_id || v.id,
    title: v.title || '',
    author: v.author?.unique_id || '',
    nickname: v.author?.nickname || '',
    cover: v.cover || v.origin_cover || null,
    duration: v.duration || null,
    plays: v.play_count ?? null,
    likes: v.digg_count ?? null,
    comments: v.comment_count ?? null,
    shares: v.share_count ?? null,
    url: `https://www.tiktok.com/@${v.author?.unique_id || 'user'}/video/${v.video_id || v.id}`,
    download: v.play ? (v.play.startsWith('http') ? v.play : `${BASE}${v.play}`) : null,
    music: v.music ? (v.music.startsWith('http') ? v.music : `${BASE}${v.music}`) : null,
  };
}

// ─── fetch dengan auto-spacing + retry rate-limit ───────────────────────────

let lastRequestAt = 0;

async function tikwmFetch(pathname, { attempts = 3 } = {}) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    if (i) await sleep(1500 + i * 1000);          // backoff sebelum retry
    const gap = lastRequestAt + 1100 - Date.now(); // spacing antar request
    if (gap > 0) await sleep(gap);
    lastRequestAt = Date.now();
    try {
      const res = await fetch(`${BASE}${pathname}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 403) {
        throw new Error('TikWM memblokir IP server ini (Cloudflare). Tunggu beberapa jam atau ganti IP.');
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let json;
      try {
        json = await res.json();
      } catch {
        throw new Error('Respon TikWM bukan JSON (kemungkinan halaman Cloudflare).');
      }
      if (json.code !== 0) {
        throw new Error(`TikWM: ${json.msg || 'rate limit'} — coba lagi sebentar`);
      }
      return json;
    } catch (err) {
      lastErr = err;
      // Blokir IP permanen → tidak ada gunanya retry.
      if (/memblokir IP|Respon TikWM bukan JSON/.test(err.message)) throw err;
    }
  }
  throw lastErr;
}

// ─── strategi query ─────────────────────────────────────────────────────────

function challengeCandidates(q) {
  const cleaned = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const words = cleaned.split(/\s+/).filter((w) => w.length > 2);
  const out = [];
  const full = words.join('');
  if (full.length > 1 && full.length <= 40) out.push(full);
  for (const w of words) if (!out.includes(w)) out.push(w);
  return out.slice(0, 4);
}

async function tryFeedSearch() {
  try {
    const res = await fetch(
      `${BASE}/api/feed/search?keywords=${encodeURIComponent(query)}&count=10&cursor=0&web=1&hd=1`,
      { headers: HEADERS, signal: AbortSignal.timeout(12_000) },
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const videos = (data?.data?.videos || []).map(mapVideo).filter((v) => v.id);
    return videos.length ? videos : null;
  } catch {
    return null;
  }
}

async function tryChallengeFlow() {
  let lastErr = null;
  for (const tag of challengeCandidates(query)) {
    let cha;
    try {
      cha = await tikwmFetch(`/api/challenge/search?keywords=${encodeURIComponent(tag)}&count=5`);
    } catch (err) {
      lastErr = err;
      continue;
    }
    const list = cha?.data?.challenge_list || [];
    if (!list.length) continue;

    for (const ch of list.slice(0, 2)) {
      try {
        const data = await tikwmFetch(
          `/api/challenge/posts?challenge_id=${ch.id}&count=10&cursor=0&web=1&hd=1`,
        );
        const videos = (data?.data?.videos || []).map(mapVideo).filter((v) => v.id);
        if (videos.length) return videos;
      } catch (err) {
        lastErr = err;
      }
    }
  }
  if (lastErr) throw lastErr;
  throw new Error('Tidak ada hasil');
}

async function search() {
  // 1. feed/search — mati karena Cloudflare, tapi coba sekali kalau dibuka lagi.
  const feed = await tryFeedSearch();
  if (feed) return feed;
  // 2. jalur utama.
  return tryChallengeFlow();
}

search()
  .then((results) =>
    process.stdout.write(`${JSON.stringify({ ok: true, data: { results } })}\n`))
  .catch((err) =>
    process.stdout.write(`${JSON.stringify({ ok: false, error: err.message })}\n`));
