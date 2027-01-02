import fs from 'node:fs';
import path from 'node:path';
import { isValidPhone, normalizePhone } from '../identity/identity.js';

const MODES = ['self', 'public'];
const ANTILINK_TYPES = ['ch', 'gb', 'yt', 'tt', 'ig', 'fb', 'tw', 'rd', 'all', 'v2'];

export function defaultDb() {
  return {
    owners: [],
    mode: 'self',
    autoDisappear: false,
    autoDisappearDuration: 30,
    antilink: {},
    muteAuto: {},
    bungkam: {},
    verify: {},
    guards: {},
    anticall: { enabled: false, message: '' },
    bannedGroups: {},
    access: [],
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

  const muteAuto = {};
  if (raw && typeof raw.muteAuto === 'object' && raw.muteAuto !== null) {
    for (const [jid, cfg] of Object.entries(raw.muteAuto)) {
      if (!jid.endsWith('@g.us') || !cfg || typeof cfg !== 'object') continue;
      muteAuto[jid] = {
        enabled: Boolean(cfg.enabled),
        users: Array.isArray(cfg.users) ? cfg.users.filter((u) => typeof u === 'string' && u) : [],
      };
    }
  }

  const bungkam = {};
  if (raw && typeof raw.bungkam === 'object' && raw.bungkam !== null) {
    for (const [jid, users] of Object.entries(raw.bungkam)) {
      if (!jid.endsWith('@g.us') || !Array.isArray(users)) continue;
      bungkam[jid] = users.filter((u) => typeof u === 'string' && u);
    }
  }

  const verify = {};
  if (raw && typeof raw.verify === 'object' && raw.verify !== null) {
    for (const [jid, cfg] of Object.entries(raw.verify)) {
      if (!jid.endsWith('@g.us') || !cfg || typeof cfg !== 'object') continue;
      verify[jid] = { enabled: Boolean(cfg.enabled) };
    }
  }

  const guards = {};
  if (raw && typeof raw.guards === 'object' && raw.guards !== null) {
    for (const [jid, cfg] of Object.entries(raw.guards)) {
      if (!jid.endsWith('@g.us') || !cfg || typeof cfg !== 'object') continue;
      guards[jid] = {
        antiforward: Boolean(cfg.antiforward),
        antimention: Boolean(cfg.antimention),
        antispamstc: Boolean(cfg.antispamstc),
        antiht: Boolean(cfg.antiht),
        spamstcLimit: Math.min(50, Math.max(2, Number(cfg.spamstcLimit) || 5)),
      };
    }
  }

  return {
    owners,
    mode: normalizeMode(raw?.mode),
    autoDisappear: Boolean(raw?.autoDisappear),
    autoDisappearDuration: normalizeDuration(raw?.autoDisappearDuration),
    antilink,
    muteAuto,
    bungkam,
    verify,
    guards,
    access: Array.isArray(raw?.access)
      ? [...new Set(raw.access.map((e) => normalizePhone(String(e).split('@')[0])).filter(isValidPhone))]
      : [],
    bannedGroups: Object.fromEntries(
      Object.entries(raw?.bannedGroups || {}).filter(([jid, v]) => jid.endsWith('@g.us') && v),
    ),
    anticall: {
      enabled: Boolean(raw?.anticall?.enabled),
      message: typeof raw?.anticall?.message === 'string' ? raw.anticall.message.slice(0, 500) : '',
    },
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
    return jid ? (this.data.antilink[jid] || null) : null;
  }

  setAntilink(jid, type, value) {
    if (!jid?.endsWith('@g.us') || !ANTILINK_TYPES.includes(type)) return false;
    const cur = this.data.antilink[jid] || {};
    cur[type] = Boolean(value);
    this.data.antilink[jid] = cur;
    this.save();
    return true;
  }

  getMuteAuto(jid) {
    return this.data.muteAuto[jid] || { enabled: false, users: [] };
  }

  setMuteAutoEnabled(jid, on) {
    if (!jid?.endsWith('@g.us')) return false;
    const cur = this.data.muteAuto[jid] || { enabled: false, users: [] };
    cur.enabled = Boolean(on);
    this.data.muteAuto[jid] = cur;
    this.save();
    return true;
  }

  addMuteAutoUser(jid, phone) {
    if (!jid?.endsWith('@g.us') || !phone) return false;
    const cur = this.data.muteAuto[jid] || { enabled: false, users: [] };
    if (!cur.users.includes(phone)) cur.users.push(phone);
    this.data.muteAuto[jid] = cur;
    this.save();
    return true;
  }

  removeMuteAutoUser(jid, phone) {
    const cur = this.data.muteAuto[jid];
    if (!cur || !phone) return false;
    cur.users = cur.users.filter((u) => u !== phone);
    this.save();
    return true;
  }

  getBungkam(jid) {
    return this.data.bungkam[jid] || [];
  }

  addBungkamUser(jid, phone) {
    if (!jid?.endsWith('@g.us') || !phone) return false;
    if (!this.data.bungkam[jid]) this.data.bungkam[jid] = [];
    if (!this.data.bungkam[jid].includes(phone)) this.data.bungkam[jid].push(phone);
    this.save();
    return true;
  }

  removeBungkamUser(jid, phone) {
    const list = this.data.bungkam[jid];
    if (!list || !phone) return false;
    this.data.bungkam[jid] = list.filter((u) => u !== phone);
    this.save();
    return true;
  }
}

Database.prototype.getVerify = function (jid) {
  return this.data.verify?.[jid] || { enabled: false };
};
Database.prototype.setVerifyEnabled = function (jid, on) {
  if (!jid?.endsWith('@g.us')) return false;
  if (!this.data.verify) this.data.verify = {};
  this.data.verify[jid] = { enabled: Boolean(on) };
  this.save();
  return true;
};

Database.prototype.getGuards = function (jid) {
  return this.data.guards?.[jid] || {
    antiforward: false, antimention: false, antispamstc: false, antiht: false, spamstcLimit: 5,
  };
};
Database.prototype.setGuard = function (jid, key, value) {
  if (!jid?.endsWith('@g.us')) return false;
  if (!['antiforward', 'antimention', 'antispamstc', 'antiht', 'spamstcLimit'].includes(key)) return false;
  if (!this.data.guards) this.data.guards = {};
  const cur = this.getGuards(jid);
  cur[key] = key === 'spamstcLimit'
    ? Math.min(50, Math.max(2, Number(value) || 5))
    : Boolean(value);
  this.data.guards[jid] = cur;
  this.save();
  return true;
};

Database.prototype.getAnticall = function () {
  return this.data.anticall || { enabled: false, message: '' };
};
Database.prototype.setAnticall = function (patch) {
  const cur = this.getAnticall();
  this.data.anticall = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : cur.enabled,
    message: patch.message !== undefined ? String(patch.message).slice(0, 500) : cur.message,
  };
  this.save();
  return this.data.anticall;
};

Database.prototype.isGroupBanned = function (jid) {
  return Boolean(this.data.bannedGroups?.[jid]);
};
Database.prototype.setGroupBanned = function (jid, banned) {
  if (!jid?.endsWith('@g.us')) return false;
  if (!this.data.bannedGroups) this.data.bannedGroups = {};
  if (banned) this.data.bannedGroups[jid] = true;
  else delete this.data.bannedGroups[jid];
  this.save();
  return true;
};

Database.prototype.hasAccess = function (candidates) {
  const list = this.data.access || [];
  return (candidates || []).some((c) => list.includes(normalizePhone(String(c).split('@')[0])));
};
Database.prototype.addAccess = function (phone) {
  const p = normalizePhone(String(phone).split('@')[0]);
  if (!isValidPhone(p)) return false;
  if (!this.data.access) this.data.access = [];
  if (!this.data.access.includes(p)) this.data.access.push(p);
  this.save();
  return true;
};
Database.prototype.delAccess = function (phone) {
  const p = normalizePhone(String(phone).split('@')[0]);
  if (!this.data.access) this.data.access = [];
  const before = this.data.access.length;
  this.data.access = this.data.access.filter((e) => e !== p);
  this.save();
  return this.data.access.length < before;
};
