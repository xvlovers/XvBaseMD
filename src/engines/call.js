import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
import { resolveFfmpeg } from './ffmpeg.js';
import { holdReconnect } from './connection.js';

const managers = new WeakMap();
const sessions = new Map();
let voip = null;

async function loadVoip() {
  if (voip) return voip;
  try {
    voip = await import('baileys-voip');
  } catch {
    throw new Error('baileys-voip belum terinstall. Jalankan: npm install baileys-voip node-datachannel');
  }
  return voip;
}

let depsEnsuring = null;

export function ensureCallDeps(log = console) {
  if (depsEnsuring) return depsEnsuring;
  depsEnsuring = (async () => {
    try {
      await import('node-datachannel');
      await loadVoip();
      return true;
    } catch {}
    log.info('[call] dependency belum ada, auto-install baileys-voip + node-datachannel...');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    await new Promise((resolve) => {
      execFile(npm, ['install', '--no-audit', '--no-fund', 'baileys-voip', 'node-datachannel'], {
        cwd: rootDir,
        timeout: 600_000,
        maxBuffer: 20 * 1024 * 1024,
      }, (err, stdout, stderr) => {
        if (err) log.warn(`[call] auto-install gagal: ${String(stderr || err.message).slice(-500)}`);
        resolve();
      });
    });
    try {
      await import('node-datachannel');
      voip = null;
      await loadVoip();
      log.info('[call] dependency siap');
      return true;
    } catch (err) {
      log.warn(`[call] node-datachannel tetap tidak bisa dimuat: ${err.message}`);
      return false;
    }
  })();
  return depsEnsuring;
}

export async function getCallManager(sock, onIncoming) {
  let entry = managers.get(sock);
  if (entry) return entry.manager;
  const { createCallManager, createNodeDatachannelDialer, createUdpDialer } = await loadVoip();
  const nodeDialer = createNodeDatachannelDialer({ timeoutMs: 8_000 });
  const udpDialer = createUdpDialer();
  const dialRelay = async (endpoint, events) => {
    try {
      return await nodeDialer(endpoint, events);
    } catch (err) {
      console.error('[CALL] relay datachannel gagal, coba UDP:', err.message);
      return udpDialer(endpoint, events);
    }
  };
  const manager = createCallManager(sock, { dialRelay });
  entry = { manager };
  managers.set(sock, entry);
  manager.on('error', (err) => console.error('[CALL]', err.message || err));
  if (onIncoming) manager.on('incoming', onIncoming);
  return manager;
}

export function getCallSession(jid) {
  return sessions.get(jid) || null;
}

export function listCallSessions() {
  return [...sessions.entries()].map(([jid, s]) => ({
    jid,
    title: s.now?.title || null,
    queue: s.queue.map((q) => q.title),
    status: s.call?.status || 'unknown',
    startedAt: s.startedAt,
    paused: s.paused,
  }));
}

async function playNext(jid, session) {
  const next = session.queue.shift();
  if (!next) {
    session.now = null;
    session.idleSince = Date.now();
    clearTimeout(session.idleTimer);
    session.idleTimer = setTimeout(() => {
      if (sessions.get(jid) === session && !session.now) {
        stopCall(jid).catch(() => {});
      }
    }, 10 * 60_000);
    session.idleTimer.unref?.();
    session.onIdle?.();
    return;
  }
  clearTimeout(session.idleTimer);
  session.idleSince = null;
  session.now = next;
  session.paused = false;
  const { createAudioResource, AudioPlayerStatus, StreamType } = await loadVoip();
  const ffmpeg = await resolveFfmpeg();
  const proc = spawn(ffmpeg, [
    '-v', 'error', '-i', next.filePath,
    '-af', 'highpass=f=90,equalizer=f=250:width_type=o:width=1:g=-4,equalizer=f=3000:width_type=o:width=1:g=5,treble=g=6:f=6000,aresample=16000:resampler=soxr:precision=28,dynaudnorm=f=250:g=15:m=8,alimiter=limit=0.95',
    '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'ignore'] });
  session.ffmpegProc = proc;
  const resource = createAudioResource(proc.stdout, { inputType: StreamType.Raw, inlineVolume: true });
  resource.volume?.setVolume(session.volume);
  session.resource = resource;
  session.player.play(resource);
  session.onTrack?.(next.title);
  session.player.once(AudioPlayerStatus.Idle, () => {
    try { session.ffmpegProc?.kill('SIGKILL'); } catch {}
    try { fs.unlinkSync(next.filePath); } catch {}
    if (sessions.get(jid) === session && session.now === next) {
      playNext(jid, session).catch((err) => console.error('[CALL] next', err.message));
    }
  });
}

export async function playInCall({ sock, jid, targetJid, isGroup, filePath, title, onIncoming, onIdle, onTrack }) {
  const ffmpeg = await resolveFfmpeg();
  process.env.FFMPEG_PATH = ffmpeg;
  const existing = sessions.get(jid);
  if (existing && existing.call?.status !== 'ended') {
    if (onIdle) existing.onIdle = onIdle;
    if (onTrack) existing.onTrack = onTrack;
    existing.queue.push({ filePath, title });
    if (!existing.now) await playNext(jid, existing);
    return { queued: Boolean(existing.now && existing.now.title !== title), position: existing.queue.length, title };
  }
  const depsOk = await ensureCallDeps();
  if (!depsOk) {
    throw new Error('node-datachannel gagal diinstall otomatis. Di Termux coba: pkg install build-essential python && npm install node-datachannel, atau jalankan bot di VPS/Pterodactyl');
  }
  const manager = await getCallManager(sock, onIncoming);
  const { createAudioPlayer, CallStatus, entersState } = await loadVoip();
  const call = isGroup
    ? await manager.startVoiceChat(jid)
    : await manager.place(targetJid);
  const player = createAudioPlayer({ behaviors: { noSubscriber: 'play' } });
  if (isGroup) call.subscribe(player);
  const releaseHold = holdReconnect();
  const presenceTimer = setInterval(() => {
    sock.sendPresenceUpdate?.('available').catch(() => {});
  }, 20_000);
  presenceTimer.unref?.();
  const session = {
    call,
    releaseHold,
    presenceTimer,
    player,
    queue: [{ filePath, title }],
    now: null,
    paused: false,
    volume: 1,
    startedAt: Date.now(),
    onIdle,
    onTrack,
    idleSince: null,
    idleTimer: null,
  };
  session.subscribed = isGroup;
  call.on('debug', (event) => {
    console.log(`[CALL-DEBUG] ${event?.type || 'event'} ${JSON.stringify(event).slice(0, 300)}`);
  });
  sessions.set(jid, session);
  call.on('stateChange', (oldState, newState) => {
    console.log(`[CALL] ${jid} ${oldState?.status || '?'} -> ${newState?.status || '?'}${newState?.endReason ? ` endReason=${JSON.stringify(newState.endReason)}` : ''}`);
    if (newState?.status === CallStatus.Active && !session.subscribed) {
      session.subscribed = true;
      try { call.subscribe(player); } catch (err) { console.error('[CALL] subscribe', err.message); }
    }
    if (newState?.status === CallStatus.Ended || newState?.status === 'ended') {
      clearInterval(session.presenceTimer);
  clearTimeout(session.idleTimer);
      clearTimeout(session.idleTimer);
      session.releaseHold?.();
      if (sessions.get(jid) === session) sessions.delete(jid);
      for (const item of [session.now, ...session.queue]) {
        if (item?.filePath) try { fs.unlinkSync(item.filePath); } catch {}
      }
    }
  });
  entersState(call, CallStatus.Active, 60_000)
    .then(() => {
      if (sessions.get(jid) === session && !session.now && session.queue.length) {
        playNext(jid, session).catch((err) => console.error('[CALL] play', err.message));
      }
    })
    .catch(() => {
      if (sessions.get(jid) === session && !session.now && session.queue.length) {
        playNext(jid, session).catch((err) => console.error('[CALL] play', err.message));
      }
    });
  setTimeout(() => {
    if (sessions.get(jid) === session && !session.now && session.queue.length) {
      playNext(jid, session).catch((err) => console.error('[CALL] play', err.message));
    }
  }, 20_000).unref?.();
  return { queued: false, title };
}

export async function stopCall(jid) {
  const session = sessions.get(jid);
  if (!session) return false;
  sessions.delete(jid);
  clearInterval(session.presenceTimer);
  session.releaseHold?.();
  try { session.player.stop(); } catch {}
  try { await session.call.hangup(); } catch {}
  for (const item of [session.now, ...session.queue]) {
    if (item?.filePath) try { fs.unlinkSync(item.filePath); } catch {}
  }
  return true;
}

export function pauseCall(jid) {
  const session = sessions.get(jid);
  if (!session || session.paused) return false;
  session.paused = session.player.pause();
  return session.paused;
}

export function resumeCall(jid) {
  const session = sessions.get(jid);
  if (!session || !session.paused) return false;
  const ok = session.player.unpause();
  if (ok) session.paused = false;
  return ok;
}

export async function skipCall(jid) {
  const session = sessions.get(jid);
  if (!session?.now) return false;
  const current = session.now;
  session.now = null;
  try { session.player.stop(); } catch {}
  try { fs.unlinkSync(current.filePath); } catch {}
  await playNext(jid, session);
  return true;
}

export function setCallVolume(jid, volume) {
  const session = sessions.get(jid);
  if (!session) return false;
  session.volume = Math.min(2, Math.max(0, volume));
  session.resource?.volume?.setVolume(session.volume);
  return true;
}
