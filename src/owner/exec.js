import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { truncate } from '../utils/helper.js';

const execAsync = promisify(exec);

export async function handleExec({ sock, m, code }) {
  const jid = m.key.remoteJid;
  if (!jid || !code?.trim()) return;

  const send = async (text) => {
    const s = String(text).trim();
    if (!s) return;
    await sock.sendMessage(jid, { text: truncate(s) }, { quoted: m }).catch(() => {});
  };

  try {
    const { stdout, stderr } = await execAsync(code, { timeout: 30000 });
    if (stdout?.trim()) await send(stdout);
    if (stderr?.trim()) await send(stderr);
  } catch (err) {
    const errText = err.stderr?.trim() || err.message || String(err);
    await send(errText);
  }
}