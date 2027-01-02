import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ytDlpLocalPath = path.join(rootDir, 'data', 'bin', 'yt-dlp');

function run(bin, args, timeout = 30_000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(String(stdout).trim());
    });
  });
}

async function versionOf(bin) {
  try {
    const version = await run(bin, ['--version'], 15_000);
    return version || null;
  } catch {
    return null;
  }
}

function isTermux() {
  return Boolean(process.env.TERMUX_VERSION) ||
    String(process.env.PREFIX || '').includes('com.termux');
}

function binaryAssets() {
  if (process.platform !== 'linux' || isTermux()) return [];
  if (process.arch === 'x64') return ['yt-dlp_linux', 'yt-dlp_musllinux'];
  if (process.arch === 'arm64') return ['yt-dlp_linux_aarch64', 'yt-dlp_musllinux_aarch64'];
  if (process.arch === 'arm') return ['yt-dlp_linux_armv7l'];
  return [];
}

async function download(url, dest) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'XvBot' },
    signal: AbortSignal.timeout(120_000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 100_000) throw new Error('file unduhan terlalu kecil');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(`${dest}.tmp`, buffer);
  fs.chmodSync(`${dest}.tmp`, 0o755);
  fs.renameSync(`${dest}.tmp`, dest);
}

async function tryInstall(log) {
  const attempts = [];
  for (const asset of binaryAssets()) {
    attempts.push({
      label: `binary ${asset}`,
      fn: () => download(
        `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`,
        ytDlpLocalPath,
      ),
    });
  }
  attempts.push({
    label: 'zipapp python',
    fn: async () => {
      const python = await versionOf('python3').then((v) => (v ? 'python3' : null)) ||
        await versionOf('python').then((v) => (v ? 'python' : null));
      if (!python) throw new Error('python tidak ada');
      await download(
        'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp',
        ytDlpLocalPath,
      );
    },
  });
  if (isTermux()) {
    attempts.push({
      label: 'pkg install yt-dlp',
      fn: () => run('pkg', ['install', '-y', 'yt-dlp'], 300_000),
    });
  }
  attempts.push({
    label: 'pip install yt-dlp',
    fn: async () => {
      const pip = await versionOf('pip3').then((v) => (v ? 'pip3' : null)) ||
        await versionOf('pip').then((v) => (v ? 'pip' : null));
      if (!pip) throw new Error('pip tidak ada');
      await run(pip, ['install', '--user', '-U', 'yt-dlp'], 300_000);
    },
  });

  for (const attempt of attempts) {
    try {
      log.info(`[yt-dlp] install via ${attempt.label}...`);
      await attempt.fn();
      const version = await versionOf(ytDlpLocalPath) || await versionOf('yt-dlp');
      if (version) return version;
      log.warn(`[yt-dlp] ${attempt.label} selesai tapi binary tidak jalan`);
    } catch (err) {
      log.warn(`[yt-dlp] ${attempt.label} gagal: ${err.message}`);
    }
  }
  return null;
}

let ensuring = null;

export function ensureYtDlp(log = console) {
  if (ensuring) return ensuring;
  ensuring = (async () => {
    const existing = await versionOf(process.env.YTDLP_PATH || 'yt-dlp') ||
      await versionOf(ytDlpLocalPath);
    if (existing) {
      log.info(`[yt-dlp] siap versi ${existing}`);
      return existing;
    }
    log.info('[yt-dlp] belum ada, auto-install...');
    const installed = await tryInstall(log);
    if (installed) log.info(`[yt-dlp] terinstall versi ${installed}`);
    else {
      log.warn('[yt-dlp] auto-install gagal, fitur .play tidak bisa dipakai');
      ensuring = null;
    }
    return installed;
  })().catch((err) => {
    log.warn(`[yt-dlp] ${err.message}`);
    return null;
  });
  return ensuring;
}
