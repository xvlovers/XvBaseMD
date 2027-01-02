const HANDLER_TIMEOUT_MS = 60_000;
const PING_INTERVAL_MS = 60_000;
const WATCHDOG_INTERVAL_MS = 30_000;
const STALE_THRESHOLD_MS = 180_000;

export class KeepaliveEngine {
  constructor(sock, opts = {}) {
    this.sock = sock;
    this.handlerTimeoutMs = opts.handlerTimeoutMs ?? HANDLER_TIMEOUT_MS;
    this.pingIntervalMs = opts.pingIntervalMs ?? PING_INTERVAL_MS;
    this.watchdogIntervalMs = opts.watchdogIntervalMs ?? WATCHDOG_INTERVAL_MS;
    this.staleThresholdMs = opts.staleThresholdMs ?? STALE_THRESHOLD_MS;
    this.lastActivity = Date.now();
    this.startedAt = Date.now();
    this.timers = [];
    this.stats = { pings: 0, pingsFail: 0, timeouts: 0, forcedReconnects: 0 };
    this._attach();
    this._start();
  }

  _attach() {
    const ev = this.sock?.ev;
    if (!ev) return;
    const touch = () => { this.lastActivity = Date.now(); };
    ev.on('messages.upsert', touch);
    ev.on('messages.update', touch);
    ev.on('connection.update', touch);
    ev.on('chats.update', touch);
  }

  _start() {
    const ping = setInterval(() => this._ping(), this.pingIntervalMs);
    const watchdog = setInterval(() => this._watchdog(), this.watchdogIntervalMs);
    for (const t of [ping, watchdog]) {
      this.timers.push(t);
      if (typeof t.unref === 'function') t.unref();
    }
  }

  async _ping() {
    const ws = this.sock?.ws;
    if (!ws || ws.readyState !== 1) return;
    this.stats.pings++;
    try {
      await this.sock.sendPresenceUpdate('available');
      this.lastActivity = Date.now();
    } catch (err) {
      this.stats.pingsFail++;
      console.error('[keepalive] ping err:', err?.message || err);
    }
  }

  _watchdog() {
    const idle = Date.now() - this.lastActivity;
    if (idle > this.staleThresholdMs) {
      console.warn(`[keepalive] stale ${Math.round(idle / 1000)}s — force close`);
      this.stats.forcedReconnects++;
      try { this.sock?.ws?.close(); } catch {}
      this.lastActivity = Date.now();
    }
  }

  wrap(fn, label) {
    const ms = this.handlerTimeoutMs;
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        this.stats.timeouts++;
        reject(new Error(`handler timeout ${ms}ms${label ? ` [${label}]` : ''}`));
      }, ms);
      if (typeof timer.unref === 'function') timer.unref();
    });
    return Promise.race([Promise.resolve().then(fn), timeout])
      .finally(() => clearTimeout(timer));
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }

  getStats() {
    return {
      ...this.stats,
      uptimeMs: Date.now() - this.startedAt,
      idleMs: Date.now() - this.lastActivity,
      stale: Date.now() - this.lastActivity > this.staleThresholdMs,
      wsState: this.sock?.ws?.readyState ?? -1,
    };
  }
}