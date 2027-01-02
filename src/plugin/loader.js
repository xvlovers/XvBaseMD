import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pluginsDir = path.join(rootDir, 'plugins');

export const DEFAULT_CATEGORY = 'main';

const state = {
  commands: new Map(),
  noPrefixMap: new Map(),
  list: [],
  byName: new Map(),
  byFile: new Map(),
};

function toArray(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function walk(dir, category, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, entry.name, files);
    } else if (entry.name.endsWith('.js')) {
      files.push({ full, category, file: path.relative(pluginsDir, full) });
    }
  }
}

async function doLoad() {
  const files = [];
  walk(pluginsDir, DEFAULT_CATEGORY, files);

  for (const { full, category, file } of files) {
    if (path.basename(file).startsWith('_')) continue;
    try {
      const url = pathToFileURL(full).href + `?t=${Date.now()}`;
      const mod = await import(url);
      const plugin = mod.default;
      if (!plugin || typeof plugin.run !== 'function') {
        console.warn(`⚠️ Plugin ${file} tidak valid (butuh run).`);
        continue;
      }
      const name = plugin.name || path.basename(file, '.js');
      const cmds = toArray(plugin.command).map((c) => String(c).toLowerCase());
      const noPrefix = toArray(plugin.noPrefix).map(String);

      const entry = {
        ...plugin,
        name,
        category,
        file,
        __fullPath: full,
        __command: cmds,
      };

      for (const cmd of cmds) {
        if (state.commands.has(cmd)) {
          console.warn(`⚠️ Command "${cmd}" duplikat (${file}).`);
          continue;
        }
        state.commands.set(cmd, entry);
      }
      for (const np of noPrefix) {
        state.noPrefixMap.set(np, entry);
      }

      state.list.push({
        name,
        file,
        category,
        command: cmds,
        owner: !!plugin.owner,
        admin: !!plugin.admin,
        group: !!plugin.group,
      });

      state.byName.set(name, entry);
      state.byFile.set(file, entry);
    } catch (err) {
      console.error(`❌ Gagal load ${file}: ${err.message}`);
    }
  }
}

export async function loadPlugins() {
  state.commands.clear();
  state.noPrefixMap.clear();
  state.list.length = 0;
  state.byName.clear();
  state.byFile.clear();
  await doLoad();
  return state;
}

export async function reloadPlugins() {
  return loadPlugins();
}

export function getPlugins() {
  return state;
}