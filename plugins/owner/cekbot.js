import { execFile } from 'node:child_process';
import { validateSession } from '../../src/engines/connection.js';
import { resolveFfmpeg } from '../../src/engines/ffmpeg.js';
import { ytDlpLocalPath } from '../../src/engines/ytdlp.js';
import { listCallSessions } from '../../src/engines/call.js';
import { formatBytes, formatDuration, isGroupJid } from '../../src/utils/helper.js';

function run(bin, args) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: 8000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      resolve(err ? null : String(stdout).trim().split('\n')[0] || null);
    });
  });
}

async function ytDlpVersion() {
  return (await run(process.env.YTDLP_PATH || 'yt-dlp', ['--version'])) ||
    (await run(ytDlpLocalPath, ['--version']));
}

async function moduleOk(name) {
  try {
    await import(name);
    return true;
  } catch {
    return false;
  }
}

function mark(ok) {
  return ok ? '✅' : '❌';
}

export default {
  name: 'cekbot',
  command: ['cekbot', 'diagnosa', 'health'],
  owner: true,
  run: async (ctx) => {
    const termux = Boolean(process.env.TERMUX_VERSION) ||
      String(process.env.PREFIX || '').includes('com.termux');
    const session = validateSession(ctx.config?.sessionDir);
    const [ytDlp, ffmpeg, voip, datachannel] = await Promise.all([
      ytDlpVersion(),
      resolveFfmpeg().catch(() => null),
      moduleOk('baileys-voip'),
      moduleOk('node-datachannel'),
    ]);
    const playOk = Boolean(ytDlp);
    const callOk = Boolean(ffmpeg && voip && datachannel);
    const L = [];
    L.push('🩺 *Cek Bot*');
    L.push('');
    L.push(`Mode: *${ctx.mode || '-'}* · Prefix: *${ctx.config?.prefix || '.'}*`);
    L.push(`Runtime: Node ${process.version} · ${termux ? 'Termux' : `${process.platform}/${process.arch}`}`);
    L.push(`Uptime proses: ${formatDuration(process.uptime() * 1000)} · RAM: ${formatBytes(process.memoryUsage().rss)}`);
    L.push(`Plugin termuat: ${ctx.plugins?.commands?.size ?? '-'} command`);
    L.push('');
    L.push(`${mark(session.status === 'valid')} Session: *${session.status}* (${session.files} file)`);
    for (const problem of session.problems) L.push(`  ⚠️ ${problem}`);
    L.push(`${mark(playOk)} .play: yt-dlp ${ytDlp ? `versi ${ytDlp}` : 'belum ada, tunggu auto-install saat start atau restart bot'}`);
    L.push(`${mark(Boolean(ffmpeg))} ffmpeg: ${ffmpeg || 'tidak ada' + (termux ? ', jalankan pkg install ffmpeg' : '')}`);
    L.push(`${mark(voip)} baileys-voip: ${voip ? 'terinstall' : 'belum terinstall'}`);
    L.push(`${mark(datachannel)} node-datachannel: ${datachannel ? 'bisa dimuat' : 'belum bisa dimuat'}`);
    L.push(`${mark(callOk)} .playcall: ${callOk ? 'dependency siap, tinggal tes call' : 'belum siap, cek baris ❌ di atas'}`);
    L.push(`Sesi call aktif: ${listCallSessions().length}`);
    const anticall = ctx.db?.getAnticall?.();
    if (anticall) L.push(`Anticall: ${anticall.enabled ? 'ON' : 'OFF'}`);
    if (isGroupJid(ctx.jid) && ctx.db?.getGuards) {
      const g = ctx.db.getGuards(ctx.jid);
      L.push('');
      L.push('*Guard grup ini*');
      L.push(`antiforward ${g.antiforward ? 'ON' : 'OFF'} · antimention ${g.antimention ? 'ON' : 'OFF'}`);
      L.push(`antispamstc ${g.antispamstc ? 'ON' : 'OFF'} (limit ${g.spamstcLimit ?? 5}) · antiht ${g.antiht ? 'ON' : 'OFF'}`);
      L.push('Catatan: admin/owner bebas guard, tes pakai member biasa.');
    }
    await ctx.reply(L.join('\n'));
  },
};
