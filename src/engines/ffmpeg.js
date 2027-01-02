import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

let cached = null;

export async function resolveFfmpeg() {
  if (cached) return cached;
  const sys = spawnSync('ffmpeg', ['-version'], { stdio: 'pipe', timeout: 3000 });
  if (sys.status === 0) {
    cached = 'ffmpeg';
    return cached;
  }
  try {
    const mod = await import('ffmpeg-static');
    const p = mod.default;
    if (p && existsSync(p)) {
      cached = p;
      return cached;
    }
  } catch {}
  throw new Error(
    'ffmpeg tidak tersedia. Termux: pkg install ffmpeg. Server: npm install ffmpeg-static.',
  );
}

function run(ffmpeg, args, input) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    proc.stdout.on('data', (d) => out.push(d));
    proc.stderr.on('data', (d) => err.push(d));
    proc.on('close', (code) => {
      if (code === 0) return resolve(Buffer.concat(out));
      const msg = Buffer.concat(err).toString().slice(0, 400);
      reject(new Error(`ffmpeg exit ${code}: ${msg}`));
    });
    proc.on('error', reject);
    proc.stdin.end(input || Buffer.alloc(0));
  });
}

export async function toSticker(input, { isVideo = false } = {}) {
  const ff = await resolveFfmpeg();
  const vf =
    'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
  const args = isVideo
    ? ['-i', 'pipe:0', '-vf', `fps=10,${vf}`, '-t', '3', '-f', 'webp', '-quality', '80', 'pipe:1']
    : ['-i', 'pipe:0', '-vf', vf, '-f', 'webp', '-quality', '80', 'pipe:1'];
  return run(ff, args, input);
}

export async function toAudio(input, { bitrate = '128k' } = {}) {
  const ff = await resolveFfmpeg();
  return run(ff, [
    '-i', 'pipe:0',
    '-vn', '-ar', '44100', '-ac', '2', '-b:a', bitrate,
    '-f', 'mp3', 'pipe:1',
  ], input);
}

export async function toVoice(input) {
  const ff = await resolveFfmpeg();
  return run(ff, [
    '-i', 'pipe:0',
    '-vn', '-c:a', 'libopus', '-b:a', '32k',
    '-vbr', 'on', '-compression_level', '10',
    '-frame_duration', '60', '-f', 'ogg', 'pipe:1',
  ], input);
}

export async function compressImage(input, quality = 8) {
  const ff = await resolveFfmpeg();
  return run(ff, [
    '-i', 'pipe:0', '-vframes', '1',
    '-q:v', String(quality),
    '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ], input);
}

export async function resize(input, width, height) {
  const ff = await resolveFfmpeg();
  const vf = `scale=${width}:${height}:force_original_aspect_ratio=decrease`;
  return run(ff, [
    '-i', 'pipe:0', '-vf', vf, '-vframes', '1',
    '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ], input);
}

export async function thumbnail(input, width = 320) {
  const ff = await resolveFfmpeg();
  return run(ff, [
    '-i', 'pipe:0', '-vframes', '1',
    '-vf', `scale=${width}:-1`,
    '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ], input);
}