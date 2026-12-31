#!/usr/bin/env node
import { startBot } from './src/bot.js';
import { loadConfig, loadEnvFile } from './src/config.js';
import { Database } from './src/database.js';
import { loadPlugins } from './src/plugin-loader.js';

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

startBot(config, db, plugins).catch((err) => {
  console.error('❌ Bot gagal start:', err);
  process.exit(1);
});