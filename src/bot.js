import {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeWASocket,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { jidToPhone } from './identity.js';
import { attachRvoSocket } from './rvo-hook.js';
import { MessageStore } from './store.js';
import { routeMessage } from './router.js';
import { clearAll } from '../engines/media-cache.js';
import { KeepaliveEngine } from '../engines/keepalive.js';
import { taskQueue } from '../engines/queue.js';
import crmstore from './crmstore.js';

const silentLogger = {
  level: 'silent',
  child: () => silentLogger,
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
};

const MAX_RECONNECT = 10;
const STABLE_UPTIME_MS = 30_000;
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 30_000;

const DISCONNECT_LABEL = {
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

function codeLabel(code) {
  if (code == null) return 'unknown';
  return DISCONNECT_LABEL[code] || String(code);
}

export async function startBot(config, db, plugins) {
  let sock = null;
  let keepalive = null;
  let reconnectAttempts = 0;
  let pairingRequested = false;
  let stopped = false;
  let connecting = false;
  let reconnectTimer = null;
  let connectedAt = 0;
  const store = new MessageStore();

  global.mainSock = null;
  global.crmstore = crmstore;

  function clearReconnectTimer() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect(reason, code) {
    if (stopped || connecting) return;
    clearReconnectTimer();

    reconnectAttempts += 1;
    if (reconnectAttempts > MAX_RECONNECT) {
      console.error(`❌ Gagal reconnect ${MAX_RECONNECT}x (${reason}). Bot berhenti.`);
      process.exitCode = 1;
      stopped = true;
      return;
    }

    const delay = Math.min(BASE_DELAY_MS * 2 ** (reconnectAttempts - 1), MAX_DELAY_MS);
    console.log(
      `🔄 Putus (${reason}${code != null ? ` / ${codeLabel(code)}` : ''}). ` +
      `Reconnect ${reconnectAttempts}/${MAX_RECONNECT} dalam ${delay / 1000}s...`,
    );

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (stopped) return;
      pairingRequested = false;
      connect().catch((err) => console.error('Reconnect error:', err));
    }, delay);
  }

  function shutdown(signal) {
    if (stopped) return;
    stopped = true;
    clearReconnectTimer();
    console.log(`\n⏹️  ${signal}, memutus koneksi...`);
    try { keepalive?.stop(); } catch {}
    try { sock?.end?.(); } catch {}
    try { sock?.ws?.close(); } catch {}
    setTimeout(() => process.exit(0), 300);
  }

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  async function warmupPlugins(s) {
    if (!plugins.byName) return;
    for (const [name, plugin] of plugins.byName) {
      if (typeof plugin.warmup !== 'function') continue;
      Promise.resolve()
        .then(() => plugin.warmup({ sock: s, config, db }))
        .catch((err) => console.error(`[WARMUP ${name}]`, err.message || err));
    }
  }

  async function connect() {
    if (connecting || stopped) return;
    connecting = true;

    let state, saveCreds;
    try {
      ({ state, saveCreds } = await useMultiFileAuthState(config.sessionDir));
    } catch (err) {
      console.error(`❌ Session rusak di "${config.sessionDir}": ${err.message}`);
      process.exitCode = 1;
      stopped = true;
      connecting = false;
      return;
    }

    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch {
      version = undefined;
    }

    const s = makeWASocket({
      version,
      auth: state,
      logger: silentLogger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      retryRequestDelayMs: 250,
      maxMsgRetryCount: 5,
      connectTimeoutMs: 30_000,
      defaultQueryTimeoutMs: 60_000,
      keepAliveIntervalMs: 25_000,
    });

    sock = s;
    global.mainSock = s;
    connecting = false;

    attachRvoSocket(s);
    crmstore.bind(s);

    if (keepalive) {
      try { keepalive.stop(); } catch {}
    }
    keepalive = new KeepaliveEngine(s);

    s.ev.on('creds.update', saveCreds);

    if (s.ws && typeof s.ws.on === 'function') {
      s.ws.on('error', (err) => {
        console.error('⚠️ WS error:', err?.message || err);
      });
    }

    let handledClose = false;

    s.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr && config.authMode === 'qr') {
        console.log('📷 Scan QR:');
        qrcode.generate(qr, { small: true });
      }

      if (
        qr &&
        config.authMode === 'pairing' &&
        !pairingRequested &&
        !state.creds.registered
      ) {
        pairingRequested = true;
        try {
          const code = await s.requestPairingCode(config.botPhoneNumber);
          const pretty = code?.match(/.{1,4}/g)?.join('-') || code;
          console.log(`🔑 Pairing code: ${pretty}`);
          console.log('   WhatsApp > Perangkat tertaut > Tautkan dengan nomor.');
        } catch (err) {
          console.error(`❌ Gagal minta pairing: ${err.message}`);
          pairingRequested = false;
        }
      }

      if (connection === 'open') {
        handledClose = false;
        connectedAt = Date.now();
        pairingRequested = false;
        const botPhone = jidToPhone(s.user?.id);
        console.log(`✅ Terhubung${botPhone ? ` sebagai ${botPhone}` : ''}.`);
        console.log(`   Ketik ${config.prefix}menu untuk mulai.`);
        setTimeout(() => { if (!stopped) warmupPlugins(s); }, 1000);
      }

      if (connection === 'close') {
        if (handledClose) return;
        handledClose = true;
        clearAll();

        const code = lastDisconnect?.error?.output?.statusCode;
        if (stopped) return;

        try { keepalive?.stop(); } catch {}

        if (
          code === DisconnectReason.loggedOut ||
          code === DisconnectReason.badSession ||
          code === DisconnectReason.forbidden
        ) {
          console.error(
            `❌ Session tidak berlaku (${codeLabel(code)}). Hapus folder session lalu restart.`,
          );
          process.exitCode = 1;
          stopped = true;
          try { s.end?.(); } catch {}
          return;
        }

        const uptime = connectedAt ? Date.now() - connectedAt : 0;
        if (uptime >= STABLE_UPTIME_MS) reconnectAttempts = 0;
        connectedAt = 0;

        try { s.end?.(); } catch {}
        try { s.ws?.close(); } catch {}

        scheduleReconnect(codeLabel(code), code);
      }
    });

    s.ev.on('messages.upsert', async ({ messages, type }) => {
      for (const m of messages) store.put(m);
      if (type !== 'notify') return;

      const botPhone = jidToPhone(s.user?.id) || config.botPhoneNumber;

      for (const m of messages) {
        if (!m.message) continue;
        const jid = m.key?.remoteJid || '';
        if (
          !jid ||
          jid === 'status@broadcast' ||
          jid.endsWith('@newsletter') ||
          jid.endsWith('@broadcast')
        ) {
          continue;
        }

        taskQueue.add(async () => {
          try {
            await keepalive.wrap(
              () => routeMessage({ sock: s, m, config, db, botPhone, plugins, store }),
              'route',
            );
          } catch (err) {
            console.error('[ROUTE ERROR]', err);
          }
        });
      }
    });
  }

  await connect();
}