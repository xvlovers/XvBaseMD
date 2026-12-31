import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { LRUCache } from 'lru-cache';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseDir = path.join(rootDir, 'lib', 'scripts');
const tmpDir = path.join(rootDir, 'data', 'tmp');

const cache = new LRUCache({ max: 200, ttl: 5 * 60 * 1000 });
const MAX_TEXT = 3500;

export function scraperReady() {
  return fs.existsSync(baseDir);
}

function parseJsonFromOutput(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch {}
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

function extractResult(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  if ('ok' in parsed) {
    const isOk = parsed.ok === true;
    return {
      ok: isOk,
      data: isOk ? parsed : null,
      message: isOk ? null : (parsed.error?.message || parsed.message || 'gagal'),
      error: parsed.error || null,
    };
  }

  if ('status' in parsed) {
    return {
      ok: parsed.status === true,
      data: parsed.data ?? null,
      message: parsed.message || null,
      error: null,
    };
  }

  if ('success' in parsed) {
    return {
      ok: parsed.success === true,
      data: parsed.data ?? (parsed.success ? parsed : null),
      message: parsed.message || null,
      error: null,
    };
  }

  if (parsed.error) {
    return {
      ok: false,
      data: null,
      message: String(parsed.error?.message || parsed.error),
      error: parsed.error,
    };
  }

  return { ok: true, data: parsed, message: null, error: null };
}

export function runScraper(rel, args = [], opts = {}) {
  const { timeout = 120_000, useCache = true } = opts;
  const script = path.join(baseDir, rel);

  if (!fs.existsSync(script)) {
    return Promise.resolve({
      ok: false, data: null,
      message: `Scraper tidak ada: lib/scripts/${rel}`,
      error: null,
    });
  }

  const key = useCache ? `${rel}|${args.join(' ')}` : null;
  if (key && cache.has(key)) return Promise.resolve(cache.get(key));

  return new Promise((resolve) => {
    const proc = spawn(process.execPath, [script, ...args.map(String)], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_OPTIONS: '' },
    });

    let stdout = '';
    let stderr = '';
    let finished = false;
    let timer = null;

    const finish = (result) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      if (key && result.ok) cache.set(key, result);
      resolve(result);
    };

    timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      finish({ ok: false, data: null, message: `timeout ${Math.round(timeout / 1000)}s`, error: null });
    }, timeout);

    proc.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    proc.on('close', (code) => {
      const parsed = parseJsonFromOutput(stdout);
      if (parsed) {
        const result = extractResult(parsed);
        if (result) {
          finish(result);
          return;
        }
      }
      finish({
        ok: false,
        data: null,
        message: (stderr.trim() || stdout.trim() || `exit ${code}`).slice(0, 500),
        error: null,
      });
    });

    proc.on('error', (err) => finish({ ok: false, data: null, message: err.message, error: null }));
  });
}

export function formatData(data, limit = MAX_TEXT) {
  if (data === null || data === undefined) return '(kosong)';
  let text;
  try { text = JSON.stringify(data, null, 2); } catch { text = String(data); }
  if (!text) text = String(data);
  if (text.length > limit) text = text.slice(0, limit) + '\n... (truncated)';
  return text;
}

export function writeTemp(buffer, ext = 'bin') {
  fs.mkdirSync(tmpDir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const full = path.join(tmpDir, name);
  fs.writeFileSync(full, buffer);
  return full;
}

export function removeTemp(file) {
  try { fs.unlinkSync(file); } catch {}
}