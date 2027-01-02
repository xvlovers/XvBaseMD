export function menuText({ botName, prefix, isOwnerUser, mode }) {
  const p = prefix;
  const lines = [`🤖 *${botName}*`, ``, `Mode: ${mode}`, ``];
  lines.push(`*Umum*`);
  lines.push(`${p}menu — menu ini`);
  lines.push(`${p}ping — cek bot`);
  lines.push(`${p}sys — CPU / GPU / memori`);
  lines.push(`${p}owner — info owner`);
  lines.push(``);
  lines.push(`*Media*`);
  lines.push(`${p}rvo — buka view-once (reply media)`);
  if (isOwnerUser) {
    lines.push(``);
    lines.push(`*Owner*`);
    lines.push(`${p}crm — extract payload (reply)`);
    lines.push(`${p}insp — inspect lengkap (reply)`);
    lines.push(`${p}run <code> — eval JS`);
    lines.push(`> <code> — eval JS cepat`);
    lines.push(`$ <shell> — exec shell`);
    lines.push(`${p}addowner — tambah owner`);
    lines.push(`${p}delowner — hapus owner`);
    lines.push(`${p}self — hanya owner`);
    lines.push(`${p}public — semua user`);
  }
  return lines.join('\n');
}

export const msg = {
  unknown: (p) => `❌ Command tidak dikenal. Ketik ${p}menu.`,
  ping: (ms) => `🏓 Pong (${ms} ms)`,
  ownerOnly: '❌ Khusus owner.',
  adminOnly: '❌ Khusus admin grup.',
  groupOnly: '❌ Hanya di grup.',
  botNotAdmin: '❌ Bot bukan admin grup.',
  error: '❌ Terjadi error.',
  addOwnerUsage: '❌ Reply/mention/nomor. Contoh: .addowner 628xxx',
  delOwnerUsage: '❌ Reply/mention/nomor. Contoh: .delowner 628xxx',
  addOwnerOk: (p) => `✅ ${p} jadi owner.`,
  addOwnerExists: (p) => `ℹ️ ${p} sudah owner.`,
  addOwnerBot: 'ℹ️ Nomor bot otomatis owner.',
  delOwnerOk: (p) => `✅ ${p} dihapus dari owner.`,
  delOwnerNotFound: (p) => `ℹ️ ${p} bukan owner.`,
  delOwnerBot: '❌ Nomor bot tidak bisa dihapus.',
  delOwnerEnv: '❌ Owner dari .env, hapus di sana.',
  invalidNumber: '❌ Nomor tidak valid. Format 62xxx.',
  modeOk: (m) => `✅ Mode: ${m}`,
  modeSame: (m) => `ℹ️ Mode sudah ${m}.`,
  crmUsage: '❌ Reply pesan untuk extract.',
  inspUsage: '❌ Reply pesan untuk inspect.',
  rvoUsage: '❌ Reply view-once lalu kirim .rvo',
  rvoFail: '❌ Gagal download media.',
  rvoExpired: '❌ Media expired. Minta kirim ulang.',
  rvoEmpty: '❌ Media kosong. Minta kirim ulang.',
  runUsage: '❌ Usage: .run <kode JS>',
  execUsage: '❌ Usage: $ <shell>',
};

export function ownerText({ botPhone, envOwners, dbOwners }) {
  const lines = ['👑 *Owner*', ''];
  if (botPhone) lines.push(`🤖 ${botPhone} (bot)`);
  for (const p of envOwners) lines.push(`⚙️ ${p} (env)`);
  for (const p of dbOwners) lines.push(`🗂️ ${p} (db)`);
  if (!botPhone && !envOwners.length && !dbOwners.length) {
    lines.push('(kosong)');
  }
  return lines.join('\n');
}

export const KIND_LABEL = {
  image: 'foto', video: 'video', audio: 'audio', text: 'teks',
};