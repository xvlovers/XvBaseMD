import fs from 'node:fs';
import path from 'node:path';

export const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60, silent: 100 };

const COLORS = {
  trace: '\x1b[90m', debug: '\x1b[36m', info: '\x1b[32m',
  warn: '\x1b[33m', error: '\x1b[31m', fatal: '\x1b[41m',
};
const RESET = '\x1b[0m';
const ICONS = { trace: '·', debug: '🐛', info: 'ℹ️', warn: '⚠️', error: '❌', fatal: '💀' };

const SECRET_RE = /\b(token|api[-_]?key|password|secret|authorization|pairing[-_]?code)\b\s*[:=]\s*\S+/gi;
const LONG_DIGITS_RE = /\b\d{12,}\b/g;

export function redact(text) {
  return String(text ?? '')
    .replace(SECRET_RE, '$1=[redacted]')
    .replace(LONG_DIGITS_RE, (d) => `${d.slice(0, 4)}***${d.slice(-2)}`);
}

function stamp(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ` +
    `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`;
}

function fmtArg(arg) {
  if (arg instanceof Error) return arg.stack || arg.message;
  if (typeof arg === 'string') return arg;
  try { return JSON.stringify(arg); } catch { return String(arg); }
}

export class Logger {
  constructor(opts = {}) {
    this.level = LEVELS[opts.level] ?? LEVELS.info;
    this.scope = opts.scope || 'bot';
    this.file = opts.file || null;
    this.maxBytes = opts.maxBytes ?? 5 * 1024 * 1024;
    this.keepFiles = opts.keepFiles ?? 3;
    this.color = opts.color ?? Boolean(process.stdout.isTTY);
    this._stream = null;
    this._bytes = 0;
    if (this.file) this._openFile();
  }

  child(scope) {
    const c = Object.create(Object.getPrototypeOf(this));
    Object.assign(c, this, { scope: `${this.scope}:${scope}` });
    return c;
  }

  _openFile() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      this._bytes = fs.existsSync(this.file) ? fs.statSync(this.file).size : 0;
      this._stream = fs.createWriteStream(this.file, { flags: 'a' });
      this._stream.on('error', () => { this._stream = null; });
    } catch {
      this._stream = null;
    }
  }

  _rotate() {
    try {
      this._stream?.end();
      for (let i = this.keepFiles - 1; i >= 1; i--) {
        const from = `${this.file}.${i}`;
        if (fs.existsSync(from)) fs.renameSync(from, `${this.file}.${i + 1}`);
      }
      if (fs.existsSync(this.file)) fs.renameSync(this.file, `${this.file}.1`);
    } catch {  }
    this._bytes = 0;
    this._openFile();
  }

  log(level, ...args) {
    if ((LEVELS[level] ?? 30) < this.level) return;
    const msg = redact(args.map(fmtArg).join(' '));
    const time = stamp();
    const tag = level.toUpperCase().padEnd(5);
    const plain = `${time} ${tag} [${this.scope}] ${msg}`;
    const out = level === 'error' || level === 'fatal' ? process.stderr : process.stdout;
    out.write(this.color
      ? `\x1b[90m${time}${RESET} ${COLORS[level]}${tag}${RESET} [${this.scope}] ${ICONS[level]} ${msg}\n`
      : `${plain}\n`);
    if (this._stream) {
      const line = `${plain}\n`;
      this._bytes += Buffer.byteLength(line);
      if (this._bytes > this.maxBytes) this._rotate();
      this._stream?.write(line);
    }
  }

  trace(...a) { this.log('trace', ...a); }
  debug(...a) { this.log('debug', ...a); }
  info(...a) { this.log('info', ...a); }
  warn(...a) { this.log('warn', ...a); }
  error(...a) { this.log('error', ...a); }
  fatal(...a) { this.log('fatal', ...a); }

  childLogger() { return this; }

  close() {
    try { this._stream?.end(); } catch {}
    this._stream = null;
  }
}

let shared = null;
export function getLogger(opts) {
  if (!shared) shared = new Logger(opts);
  return shared;
}
export function createLogger(opts) {
  return new Logger(opts);
}
