import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidPhone, normalizePhone } from './identity.js';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnvFile(envPath = path.join(rootDir, '.env')) {
  if (typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile(envPath); return; } catch { return; }
  }
  let text;
  try { text = fs.readFileSync(envPath, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function parseOwners(raw) {
  if (!raw) return [];
  const out = [];
  for (const part of String(raw).split(',')) {
    if (!part.trim()) continue;
    const phone = normalizePhone(part);
    if (!phone || !isValidPhone(phone)) {
      throw new Error(`BOT_OWNER tidak valid: "${part.trim()}". Format 62xxx.`);
    }
    if (!out.includes(phone)) out.push(phone);
  }
  return out;
}

export function loadConfig(env = process.env) {
  const authMode = String(env.AUTH_MODE || 'pairing').toLowerCase();
  if (!['qr', 'pairing'].includes(authMode)) {
    throw new Error(`AUTH_MODE harus "qr" atau "pairing".`);
  }
  const botPhoneNumber = normalizePhone(env.BOT_PHONE_NUMBER);
  if (authMode === 'pairing' && !isValidPhone(botPhoneNumber)) {
    throw new Error('AUTH_MODE=pairing butuh BOT_PHONE_NUMBER valid (62xxx).');
  }
  const maxMediaMb = Number(env.MAX_MEDIA_MB || 50);
  if (!Number.isFinite(maxMediaMb) || maxMediaMb < 1 || maxMediaMb > 200) {
    throw new Error('MAX_MEDIA_MB harus angka 1-200.');
  }
  const prefix = String(env.BOT_PREFIX || '.');
  if (!prefix || prefix.length > 3 || /\s/.test(prefix)) {
    throw new Error('BOT_PREFIX harus 1-3 karakter tanpa spasi.');
  }
  return {
    botName: String(env.BOT_NAME || 'XvBot'),
    prefix,
    authMode,
    botPhoneNumber,
    envOwners: parseOwners(env.BOT_OWNER),
    maxMediaBytes: Math.floor(maxMediaMb * 1024 * 1024),
    maxMediaMb,
    sessionDir: path.resolve(rootDir, env.SESSION_DIR || 'session'),
    dbFile: path.resolve(rootDir, env.DB_FILE || 'data/database.json'),
  };
}