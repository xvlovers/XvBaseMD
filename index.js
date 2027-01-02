#!/usr/bin/env node
import { startBot } from './src/core/bot.js';
import { loadConfig, loadEnvFile } from './src/core/config.js';
import { Database } from './src/database/database.js';
import { loadPlugins } from './src/plugin/loader.js';
import { ensureYtDlp } from './src/engines/ytdlp.js';
import { ensureCallDeps } from './src/engines/call.js';

loadEnvFile();

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(`❌ Konfigurasi salah: ${err.message}`);
  process.exit(1);
}

const db = new Database(config.dbFile);
db.load();

const plugins = await loadPlugins();
console.log(`🔌 ${plugins.list.length} plugin dimuat`);

const cats = new Map();
for (const p of plugins.list) {
  cats.set(p.category, (cats.get(p.category) || 0) + 1);
}
console.log(`   Kategori: ${[...cats.entries()].map(([c, n]) => `${c}:${n}`).join(' ')}`);

console.log(`🤖 ${config.botName}`);
console.log(`   Auth: ${config.authMode} | Prefix: ${config.prefix} | Akses: ${db.mode}`);

ensureYtDlp();
ensureCallDeps();

startBot(config, db, plugins).catch((err) => {
  console.error('❌ Bot gagal start:', err);
  process.exit(1);
});