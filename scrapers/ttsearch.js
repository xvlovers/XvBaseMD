#!/usr/bin/env node
'use strict';

const query = process.argv.slice(2).join(' ').trim();
if (!query) {
  process.stdout.write(`${JSON.stringify({ ok: false, error: 'Query kosong' })}\n`);
  process.exit(0);
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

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
    download: v.play ? (v.play.startsWith('http') ? v.play : `https://www.tikwm.com${v.play}`) : null,
    music: v.music ? (v.music.startsWith('http') ? v.music : `https://www.tikwm.com${v.music}`) : null
  };
}

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function search() {
  try {
    const data = await getJson(`https://www.tikwm.com/api/feed/search?keywords=${encodeURIComponent(query)}&count=10&cursor=0&web=1&hd=1`);
    const videos = (data?.data?.videos || []).map(mapVideo).filter((v) => v.id);
    if (videos.length) return videos;
  } catch {}
  const tag = query.replace(/[^\w]/g, '');
  const cha = await getJson(`https://www.tikwm.com/api/challenge/search?keywords=${encodeURIComponent(tag)}&count=5`);
  const challenge = cha?.data?.challenge_list?.[0];
  if (!challenge) throw new Error('Tidak ada hasil');
  const data = await getJson(`https://www.tikwm.com/api/challenge/posts?challenge_id=${challenge.id}&count=10&cursor=0&web=1&hd=1`);
  const videos = (data?.data?.videos || []).map(mapVideo).filter((v) => v.id);
  if (!videos.length) throw new Error('Tidak ada hasil');
  return videos;
}

search()
  .then((results) => process.stdout.write(`${JSON.stringify({ ok: true, data: { results } })}\n`))
  .catch((err) => process.stdout.write(`${JSON.stringify({ ok: false, error: err.message })}\n`));
