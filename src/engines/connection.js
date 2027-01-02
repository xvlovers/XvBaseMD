import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from './logger.js';

export const DisconnectReason = {
  connectionClosed: 428,
  connectionLost: 408,
  connectionReplaced: 440,
  timedOut: 408,
  loggedOut: 401,
  badSession: 500,
  restartRequired: 515,
  multideviceMismatch: 411,
  forbidden: 403,
  unavailableService: 503,
};

export class TimeoutError extends Error {
  constructor(label, ms) {
    super(`Timeout ${ms}ms${label ? ` [${label}]` : ''}`);
    this.name = 'TimeoutError';
    this.label = label;
    this.ms = ms;
  }
}

export function withTimeout(fn, ms, label = '') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(fn), timeout])
    .finally(() => clearTimeout(timer));
}

export async function retry(fn, opts = {}) {
  const attempts = opts.attempts ?? 3;
  const baseMs = opts.baseMs ?? 1000;
  const maxMs = opts.maxMs ?? 15000;
  const timeoutMs = opts.timeoutMs ?? 0;
  const label = opts.label ?? '';
  const shouldRetry = opts.shouldRetry ?? (() => true);
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return timeoutMs > 0
        ? await withTimeout(fn, timeoutMs, label)
        : await fn();
    } catch (err) {
      lastErr = err;
      if (i >= attempts || !shouldRetry(err, i)) break;
      const delay = Math.min(baseMs * 2 ** (i - 1), maxMs) * (0.7 + Math.random() * 0.6);
      opts.onRetry?.(err, i, Math.round(delay));
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

export function validateSession(sessionDir) {
  const result = {
    status: 'missing',
    registered: false,
    hasCreds: false,
    hasKeys: false,
    files: 0,
    credsAgeMs: null,
    problems: [],
  };
  if (!sessionDir || !fs.existsSync(sessionDir)) return result;

  let entries = [];
  try { entries = fs.readdirSync(sessionDir); } catch (err) {
    result.status = 'corrupt';
    result.problems.push(`folder session tidak terbaca: ${err.message}`);
    return result;
  }
  result.files = entries.length;
  result.hasKeys = entries.some((f) => f.startsWith('pre-key-') || f.startsWith('session-') || f.startsWith('sender-key-'));

  const credsPath = path.join(sessionDir, 'creds.json');
  if (!fs.existsSync(credsPath)) {
    result.status = entries.length ? 'corrupt' : 'missing';
    if (entries.length) result.problems.push('creds.json hilang tapi file session lain ada');
    return result;
  }
  result.hasCreds = true;
  try {
    const stat = fs.statSync(credsPath);
    result.credsAgeMs = Date.now() - stat.mtimeMs;
    if (stat.size === 0) throw new Error('creds.json kosong (0 byte)');
    const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
    const required = ['noiseKey', 'signedIdentityKey', 'signedPreKey', 'registrationId', 'advSecretKey'];
    for (const key of required) {
      if (creds[key] == null) result.problems.push(`creds.json: field ${key} hilang`);
    }
    result.registered = Boolean(creds.registered && creds.me?.id);
    if (result.problems.length) {
      result.status = 'corrupt';
    } else {
      result.status = result.registered ? 'valid' : 'unregistered';
    }
  } catch (err) {
    result.status = 'corrupt';
    result.problems.push(`creds.json rusak: ${err.message}`);
  }
  return result;
}

const FATAL_CODES = new Set([
  DisconnectReason.loggedOut,
  DisconnectReason.badSession,
  DisconnectReason.forbidden,
  DisconnectReason.multideviceMismatch,
]);

const LABELS = {
  [DisconnectReason.loggedOut]: 'loggedOut',
  [DisconnectReason.badSession]: 'badSession',
  [DisconnectReason.connectionClosed]: 'connectionClosed',
  [DisconnectReason.connectionLost]: 'connectionLost',
  [DisconnectReason.connectionReplaced]: 'connectionReplaced',
  [DisconnectReason.timedOut]: 'timedOut',
  [DisconnectReason.restartRequired]: 'restartRequired',
  [DisconnectReason.multideviceMismatch]: 'multideviceMismatch',
  [DisconnectReason.forbidden]: 'forbidden',
  [DisconnectReason.unavailableService]: 'unavailableService',
};

export function disconnectInfo(code) {
  return {
    code: code ?? null,
    label: code == null ? 'unknown' : (LABELS[code] || String(code)),
    fatal: FATAL_CODES.has(code),

    immediate: code === DisconnectReason.restartRequired,
  };
}

let reconnectHolds = 0;

export function holdReconnect() {
  reconnectHolds++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    reconnectHolds = Math.max(0, reconnectHolds - 1);
  };
}

export function reconnectHeld() {
  return reconnectHolds > 0;
}

export class ConnectionEngine {
  constructor(opts = {}) {
    this.log = opts.logger || createLogger({ scope: 'conn' });
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 45_000;
    this.heartbeatMs = opts.heartbeatMs ?? 60_000;
    this.heartbeatTimeoutMs = opts.heartbeatTimeoutMs ?? 15_000;
    this.staleMs = opts.staleMs ?? 180_000;
    this.watchdogMs = opts.watchdogMs ?? 30_000;
    this.handlerTimeoutMs = opts.handlerTimeoutMs ?? 60_000;
    this.maxReconnect = opts.maxReconnect ?? 10;
    this.reconnectBaseMs = opts.reconnectBaseMs ?? 2_000;
    this.reconnectMaxMs = opts.reconnectMaxMs ?? 30_000;
    this.stableUptimeMs = opts.stableUptimeMs ?? 30_000;

    this.state = 'idle';
    this.sock = null;
    this.attempts = 0;
    this.connectedAt = 0;
    this.lastActivity = Date.now();
    this.lastDisconnect = null;
    this.pairingRequested = false;
    this.stats = {
      connects: 0, opens: 0, closes: 0, reconnects: 0,
      heartbeats: 0, heartbeatFails: 0, staleForceClose: 0,
      connectTimeouts: 0, handlerTimeouts: 0, pairingRequests: 0,
    };
    this._timers = new Set();
    this._connecting = false;
    this._stopped = false;
    this._onReconnect = opts.onReconnect || null;
    this._onFatal = opts.onFatal || null;
  }

  _timer(fn, ms, interval = false) {
    const t = interval ? setInterval(fn, ms) : setTimeout(fn, ms);
    t.unref?.();
    this._timers.add(t);
    return t;
  }

  _clear(t) {
    if (!t) return;
    clearTimeout(t);
    clearInterval(t);
    this._timers.delete(t);
  }

  clearAllTimers() {
    for (const t of this._timers) { clearTimeout(t); clearInterval(t); }
    this._timers.clear();
  }

  touch() { this.lastActivity = Date.now(); }

  beginConnect() {
    if (this._stopped || this._connecting) return false;
    this._connecting = true;
    this.state = 'connecting';
    this.stats.connects++;
    this.pairingRequested = false;

    this._clear(this._connectWatchdog);
    this._connectWatchdog = this._timer(() => {
      if (this.state !== 'connecting') return;
      this.stats.connectTimeouts++;
      this.log.warn(`connect macet >${this.connectTimeoutMs / 1000}s, paksa tutup socket`);
      this.forceClose('connect-timeout');
    }, this.connectTimeoutMs);
    return true;
  }

  attach(sock) {
    this.sock = sock;
    this._connecting = false;
    const ev = sock?.ev;
    if (ev) {
      const touch = () => this.touch();
      ev.on('messages.upsert', touch);
      ev.on('messages.update', touch);
      ev.on('chats.update', touch);
      ev.on('connection.update', touch);
    }
    sock?.ws?.on?.('error', (err) => {
      this.log.warn(`ws error: ${err?.message || err}`);
    });
  }

  onQr() {

    this._clear(this._connectWatchdog);
    this.touch();
  }

  async requestPairing(sock, phone) {
    if (this.pairingRequested) return null;
    this.pairingRequested = true;
    this.stats.pairingRequests++;
    try {
      const code = await withTimeout(
        () => sock.requestPairingCode(phone), 20_000, 'pairing',
      );
      return code;
    } catch (err) {
      this.pairingRequested = false;
      throw err;
    }
  }

  onOpen() {
    this._clear(this._connectWatchdog);
    this.state = 'open';
    this.connectedAt = Date.now();
    this.pairingRequested = false;
    this.stats.opens++;
    this.touch();
    this._startHeartbeat();
  }

  async _probe() {
    const ws = this.sock?.ws;
    if (!ws || ws.readyState !== 1 || this.state !== 'open') return false;
    await withTimeout(
      () => this.sock.sendPresenceUpdate('available'),
      this.heartbeatTimeoutMs, 'heartbeat',
    );
    this.stats.heartbeats++;
    this._heartbeatFails = 0;
    this.touch();
    return true;
  }

  _startHeartbeat() {
    this._clear(this._heartbeat);
    this._clear(this._watchdog);
    this._heartbeatFails = 0;
    this._lastWatchdogTick = Date.now();
    this._heartbeat = this._timer(async () => {
      if (reconnectHeld()) {
        this.touch();
        try { await this._probe(); } catch {}
        return;
      }
      try {
        await this._probe();
      } catch (err) {
        this.stats.heartbeatFails++;
        this._heartbeatFails++;
        this.log.warn(`heartbeat gagal: ${err.message}`);
        if (this._heartbeatFails >= 3) {
          this.log.warn('heartbeat gagal 3x berturut-turut, paksa reconnect');
          this.forceClose('heartbeat-fail');
        }
      }
    }, this.heartbeatMs, true);

    this._watchdog = this._timer(async () => {
      const now = Date.now();
      const tickGap = now - this._lastWatchdogTick;
      this._lastWatchdogTick = now;
      if (this.state !== 'open') return;

      if (tickGap > this.watchdogMs * 3) {
        this.log.info(`proses sempat tertidur ${Math.round(tickGap / 1000)}s, cek koneksi...`);
        this.touch();
        try { await this._probe(); } catch {  }
        return;
      }
      if (reconnectHeld()) {
        this.touch();
        return;
      }
      const idle = now - this.lastActivity;
      if (idle > this.staleMs) {

        try {
          await this._probe();
          this.log.info(`idle ${Math.round(idle / 1000)}s tapi probe OK, koneksi sehat`);
        } catch (err) {
          this.stats.staleForceClose++;
          this.log.warn(`stale ${Math.round(idle / 1000)}s dan probe gagal (${err.message}), paksa reconnect`);
          this.forceClose('stale');
        }
      }
    }, this.watchdogMs, true);
  }

  forceClose(reason) {
    if (reconnectHeld() && reason !== 'connect-timeout') {
      this.log.info(`reconnect ditahan selama call aktif (${reason})`);
      this.touch();
      this._heartbeatFails = 0;
      return;
    }
    try { this.sock?.ws?.close(); } catch {}
    try { this.sock?.end?.(new Error(reason)); } catch {}
  }

  onClose(code) {
    const info = disconnectInfo(code);
    this.lastDisconnect = { ...info, at: new Date().toISOString() };
    this.stats.closes++;
    this._clear(this._connectWatchdog);
    this._clear(this._heartbeat);
    this._clear(this._watchdog);
    this._connecting = false;

    const uptime = this.connectedAt ? Date.now() - this.connectedAt : 0;
    this.connectedAt = 0;
    if (uptime >= this.stableUptimeMs) this.attempts = 0;

    if (this._stopped) { this.state = 'stopped'; return info; }

    if (info.fatal) {
      this.state = 'fatal';
      this.log.error(`session tidak berlaku (${info.label}). Hapus folder session lalu restart.`);
      this._onFatal?.(info);
      return info;
    }

    if (!info.immediate) this.attempts++;
    if (this.attempts > this.maxReconnect) {
      this.state = 'fatal';
      this.log.error(`gagal reconnect ${this.maxReconnect}x (${info.label}). Bot berhenti.`);
      this._onFatal?.({ ...info, label: 'maxReconnect' });
      return info;
    }

    const base = info.immediate
      ? 500
      : Math.min(this.reconnectBaseMs * 2 ** (this.attempts - 1), this.reconnectMaxMs);
    const delay = Math.round(base * (0.7 + Math.random() * 0.6));
    this.state = 'waiting';
    this.stats.reconnects++;
    this.log.warn(
      `putus (${info.label}), uptime ${Math.round(uptime / 1000)}s. ` +
      `Reconnect ${info.immediate ? 'segera' : `${this.attempts}/${this.maxReconnect}`} dalam ${(delay / 1000).toFixed(1)}s`,
    );
    this._clear(this._reconnectTimer);
    this._reconnectTimer = this._timer(() => {
      if (this._stopped) return;
      Promise.resolve()
        .then(() => this._onReconnect?.())
        .catch((err) => this.log.error(`reconnect error: ${err?.message || err}`));
    }, delay);
    return info;
  }

  wrap(fn, label = 'handler') {
    return withTimeout(fn, this.handlerTimeoutMs, label)
      .catch((err) => {
        if (err instanceof TimeoutError) this.stats.handlerTimeouts++;
        throw err;
      });
  }

  stop() {
    this._stopped = true;
    this.state = 'stopped';
    this.clearAllTimers();
  }

  getHealth() {
    const now = Date.now();
    return {
      state: this.state,
      uptimeMs: this.connectedAt ? now - this.connectedAt : 0,
      idleMs: now - this.lastActivity,
      attempts: this.attempts,
      maxReconnect: this.maxReconnect,
      wsState: this.sock?.ws?.readyState ?? -1,
      lastDisconnect: this.lastDisconnect,
      stats: { ...this.stats },
    };
  }
}
