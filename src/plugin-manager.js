import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { getPlugins } from './plugin-loader.js';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginsDir = path.join(rootDir, 'plugins');

export function listPluginFiles() {
  const result = [];
  function walk(dir, category) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, entry.name);
      } else if (entry.name.endsWith('.js')) {
        const rel = path.relative(pluginsDir, full);
        result.push({
          name: entry.name.replace(/\.js$/, ''),
          file: rel,
          category,
          fullPath: full,
        });
      }
    }
  }
  walk(pluginsDir, 'main');
  return result;
}

export function findPluginFile(name) {
  const clean = String(name).replace(/\.js$/, '').trim().toLowerCase();
  const all = listPluginFiles();

  for (const f of all) {
    if (f.name.toLowerCase() === clean) return f;
  }

  const plugins = getPlugins();
  for (const p of plugins.list) {
    if (p.command.includes(clean)) {
      return all.find((f) => f.file === p.file) || null;
    }
  }

  for (const f of all) {
    if (f.file.toLowerCase().includes(clean)) return f;
  }
  return null;
}

export function readPluginFile(file) {
  return fs.readFileSync(file.fullPath, 'utf8');
}

export function validateSyntax(fullPath) {
  try {
    execFileSync(process.execPath, ['--check', fullPath], { stdio: 'pipe' });
    return { ok: true };
  } catch (err) {
    const stderr = err.stderr?.toString() || err.message || String(err);
    return { ok: false, error: stderr };
  }
}

export function savePlugin({ name, category = 'plugin', code }) {
  const cleanName = String(name).replace(/[^a-zA-Z0-9_-]/g, '').replace(/\.js$/i, '');
  if (!cleanName) return { ok: false, error: 'Nama plugin tidak valid.' };
  const cleanCat = String(category || 'plugin').replace(/[^a-zA-Z0-9_-]/g, '') || 'plugin';

  const dir = path.join(pluginsDir, cleanCat);
  fs.mkdirSync(dir, { recursive: true });

  const fullPath = path.join(dir, `${cleanName}.js`);
  const tmpPath = path.join(dir, `${cleanName}.tmp-${process.pid}.js`);

  fs.writeFileSync(tmpPath, code, 'utf8');
  const check = validateSyntax(tmpPath);
  try { fs.unlinkSync(tmpPath); } catch {}

  if (!check.ok) return { ok: false, error: check.error };

  fs.writeFileSync(fullPath, code, 'utf8');
  return {
    ok: true,
    file: path.relative(pluginsDir, fullPath),
    category: cleanCat,
    name: cleanName,
  };
}

export function deletePlugin(file) {
  if (!file?.fullPath) return { ok: false, error: 'File tidak ditemukan.' };
  try {
    fs.unlinkSync(file.fullPath);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}