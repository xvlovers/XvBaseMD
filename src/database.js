import fs from 'node:fs';
import path from 'node:path';
import { isValidPhone, normalizePhone } from './identity.js';

const MODES = ['self', 'public'];
const ANTILINK_TYPES = ['ch', 'gb', 'yt', 'tt', 'ig', 'fb', 'tw', 'rd', 'all', 'v2'];

export function defaultDb() {
  return {
    owners: [],
    mode: 'self',
    autoDisappear: false,
    autoDisappearDuration: 30,
    antilink: {},
  };
}

export function normalizeMode(raw) {
  const m = String(raw || '').toLowerCase();
  return MODES.includes(m) ? m : 'self';
}

export function normalizeDuration(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 3600) return 30;
  return Math.floor(n);
}

export function normalizeDb(raw) {
  const owners = [];
  if (raw && Array.isArray(raw.owners)) {
    for (const entry of raw.owners) {
      const phone = normalizePhone(String(entry).split('@')[0]);
      if (isValidPhone(phone) && !owners.includes(phone)) owners.push(phone);
    }
  }

  const antilink = {};
  if (raw && typeof raw.antilink === 'object' && raw.antilink !== null) {
    for (const [jid, settings] of Object.entries(raw.antilink)) {
      if (!jid.endsWith('@g.us') || !settings || typeof settings !== 'object') continue;
      const entry = {};
      for (const t of ANTILINK_TYPES) entry[t] = Boolean(settings[t]);
      antilink[jid] = entry;
    }
  }

  return {
    owners,
    mode: normalizeMode(raw?.mode),
    autoDisappear: Boolean(raw?.autoDisappear),
    autoDisappearDuration: normalizeDuration(raw?.autoDisappearDuration),
    antilink,
  };
}

export class Database {
  constructor(filePath, logger = console) {
    this.filePath = filePath;
    this.logger = logger;
    this.data = defaultDb();
  }

  load() {
    if (!fs.existsSync(this.filePath)) {
      this.data = defaultDb();
      this.save();
      return this.data;
    }
    try {
      const text = fs.readFileSync(this.filePath, 'utf8');
      this.data = normalizeDb(JSON.parse(text));
    } catch (err) {
      const backup = `${this.filePath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      try { fs.copyFileSync(this.filePath, backup); } catch {}
      this.logger.warn(`⚠️ DB korup (${err.message}). Backup: ${backup}`);
      this.data = defaultDb();
      this.save();
    }
    return this.data;
  }

  save() {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2) + '\n');
    fs.renameSync(tmp, this.filePath);
  }

  get owners() { return this.data.owners; }
  get mode() { return this.data.mode; }
  get autoDisappear() { return this.data.autoDisappear; }
  get autoDisappearDuration() { return this.data.autoDisappearDuration; }

  setMode(mode) {
    const m = normalizeMode(mode);
    if (m === this.data.mode) return false;
    this.data.mode = m;
    this.save();
    return true;
  }

  setAutoDisappear(on) {
    const next = Boolean(on);
    if (next === this.data.autoDisappear) return false;
    this.data.autoDisappear = next;
    this.save();
    return true;
  }

  setAutoDisappearDuration(seconds) {
    const n = normalizeDuration(seconds);
    if (n === this.data.autoDisappearDuration) return false;
    this.data.autoDisappearDuration = n;
    this.save();
    return true;
  }

  addOwner(phone) {
    const n = normalizePhone(phone);
    if (!isValidPhone(n)) return 'invalid';
    if (this.data.owners.includes(n)) return 'exists';
    this.data.owners.push(n);
    this.save();
    return 'added';
  }

  removeOwner(phone) {
    const n = normalizePhone(phone);
    if (!isValidPhone(n)) return 'invalid';
    const idx = this.data.owners.indexOf(n);
    if (idx === -1) return 'not-found';
    this.data.owners.splice(idx, 1);
    this.save();
    return 'removed';
  }

  getAntilink(jid) {
    if (!jid) return null;
    return this.data.antilink[jid] || null;
  }

  setAntilink(jid, type, value) {
    if (!jid || !jid.endsWith('@g.us')) return false;
    if (!ANTILINK_TYPES.includes(type)) return false;
    const current = this.data.antilink[jid] || {};
    current[type] = Boolean(value);
    this.data.antilink[jid] = current;
    this.save();
    return true;
  }

  clearAntilink(jid) {
    if (!jid) return false;
    if (!(jid in this.data.antilink)) return false;
    delete this.data.antilink[jid];
    this.save();
    return true;
  }
}