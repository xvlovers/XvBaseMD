import {
  Browsers,
  fetchLatestBaileysVersion,
  makeWASocket,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { jidToPhone } from '../identity/identity.js';
import { attachRvoSocket } from '../media/rvo-hook.js';
import { MessageStore } from '../database/store.js';
import { routeMessage } from './router.js';
import { clearAll } from '../engines/media-cache.js';
import { ConnectionEngine, validateSession, withTimeout } from '../engines/connection.js';
import { createLogger } from '../engines/logger.js';
import { taskQueue } from '../engines/queue.js';
import crmstore from '../database/crmstore.js';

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

let cachedVersion;
async function baileysVersion(log) {
  if (cachedVersion) return cachedVersion;
  try {
    const { version } = await withTimeout(
      () => fetchLatestBaileysVersion(), 10_000, 'fetchLatestBaileysVersion',
    );
    cachedVersion = version;
  } catch (err) {
    log.warn(`gagal ambil versi Baileys terbaru (${err.message}), pakai bawaan library`);
    cachedVersion = undefined;
  }
  return cachedVersion;
}

export async function startBot(config, db, plugins) {
  const log = createLogger({
    scope: 'bot',
    level: config.logLevel,
    file: config.logFile,
    maxBytes: (config.logMaxMb || 5) * 1024 * 1024,
  });
  const store = new MessageStore();
  let sock = null;
  let stopped = false;

  global.mainSock = null;
  global.crmstore = crmstore;

  const engine = new ConnectionEngine({
    logger: log.child('conn'),
    connectTimeoutMs: config.connectTimeoutMs,
    heartbeatMs: config.heartbeatMs,
    staleMs: config.staleMs,
    handlerTimeoutMs: config.handlerTimeoutMs,
    maxReconnect: config.reconnectMax,
    reconnectBaseMs: config.reconnectBaseMs,
    reconnectMaxMs: config.reconnectMaxDelayMs,
    onReconnect: () => connect(),
    onFatal: () => {
      stopped = true;
      process.exitCode = 1;
      try { sock?.end?.(); } catch {}
    },
  });
  global.connectionEngine = engine;

  function shutdown(signal) {
    if (stopped) return;
    stopped = true;
    log.info(`${signal}, memutus koneksi...`);
    engine.stop();
    try { sock?.end?.(); } catch {}
    try { sock?.ws?.close(); } catch {}
    log.close();
    setTimeout(() => process.exit(0), 300);
  }

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => {
    log.error(`unhandledRejection: ${err?.stack || err}`);
  });
  process.on('uncaughtException', (err) => {
    log.fatal(`uncaughtException: ${err?.stack || err}`);
  });

  async function warmupPlugins(s) {
    if (!plugins.byName) return;
    for (const [name, plugin] of plugins.byName) {
      if (typeof plugin.warmup !== 'function') continue;
      Promise.resolve()
        .then(() => plugin.warmup({ sock: s, config, db }))
        .catch((err) => log.warn(`[WARMUP ${name}] ${err.message || err}`));
    }
  }

  async function connect() {
    if (stopped || !engine.beginConnect()) return;

    const session = validateSession(config.sessionDir);
    if (session.status === 'valid') {
      log.info(`session valid (${session.files} file), lanjut connect`);
    } else if (session.status === 'unregistered' || session.status === 'missing') {
      log.info(`session ${session.status}, butuh ${config.authMode === 'qr' ? 'scan QR' : 'pairing code'}`);
    } else if (session.status === 'corrupt') {
      log.error(`session rusak: ${session.problems.join('; ')}`);
      log.error('hapus folder session lalu restart untuk pairing ulang.');
      engine.stop();
      stopped = true;
      process.exitCode = 1;
      return;
    }

    let state, saveCreds;
    try {
      ({ state, saveCreds } = await withTimeout(
        () => useMultiFileAuthState(config.sessionDir), 15_000, 'useMultiFileAuthState',
      ));
    } catch (err) {
      log.error(`session gagal dimuat: ${err.message}`);
      engine.onClose(null);
      return;
    }

    const version = await baileysVersion(log);

    const s = makeWASocket({
      version,
      auth: state,
      logger: silentLogger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      retryRequestDelayMs: 250,
      maxMsgRetryCount: 5,
      connectTimeoutMs: 30_000,
      defaultQueryTimeoutMs: config.queryTimeoutMs,
      keepAliveIntervalMs: 25_000,
    });

    sock = s;
    global.mainSock = s;
    engine.attach(s);

    attachRvoSocket(s);
    crmstore.bind(s);

    s.ev.on('creds.update', saveCreds);

    let handledClose = false;

    s.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        engine.onQr();
        if (config.authMode === 'qr') {
          log.info('scan QR berikut:');
          qrcode.generate(qr, { small: true });
        } else if (!state.creds.registered) {
          try {
            const code = await engine.requestPairing(s, config.botPhoneNumber);
            if (code) {
              const pretty = code.match(/.{1,4}/g)?.join('-') || code;

              console.log(`🔑 Pairing code: ${pretty}`);
              console.log('   WhatsApp > Perangkat tertaut > Tautkan dengan nomor.');
            }
          } catch (err) {
            log.error(`gagal minta pairing: ${err.message}`);
          }
        }
      }

      if (connection === 'open') {
        handledClose = false;
        engine.onOpen();
        const botPhone = jidToPhone(s.user?.id);
        log.info(`terhubung${botPhone ? ` sebagai ${botPhone}` : ''}, ketik ${config.prefix}menu untuk mulai`);
        setTimeout(() => { if (!stopped) warmupPlugins(s); }, 1000);
      }

      if (connection === 'close') {
        if (handledClose) return;
        handledClose = true;
        clearAll();
        if (stopped) return;
        const code = lastDisconnect?.error?.output?.statusCode;
        try { s.end?.(); } catch {}
        try { s.ws?.close(); } catch {}
        engine.onClose(code);
      }
    });

    s.ev.on('group-participants.update', async (update) => {
      if (!plugins.byName) return;
      const botPhone = jidToPhone(s.user?.id) || config.botPhoneNumber;
      for (const [name, plugin] of plugins.byName) {
        if (typeof plugin.onParticipantsUpdate !== 'function') continue;
        try {
          await engine.wrap(
            () => plugin.onParticipantsUpdate({ sock: s, config, db, plugins, store, botPhone, update }),
            `participants:${name}`,
          );
        } catch (err) {
          log.error(`[PARTICIPANTS ${name}] ${err?.stack || err}`);
        }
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
            await engine.wrap(
              () => routeMessage({ sock: s, m, config, db, botPhone, plugins, store }),
              'route',
            );
          } catch (err) {
            log.error(`[ROUTE] ${err?.stack || err}`);
          }
        });
      }
    });
  }

  await connect();
  return { engine, log };
}
