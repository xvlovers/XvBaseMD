/*
 * crmstore — SQLite message + node store.
 * Simpan semua pesan masuk (WebMessageInfo) + raw node (additionalNodes)
 * untuk .crm dan .insp. Pakai node:sqlite (Node >= 22.13).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  proto,
  generateWAMessage,
  generateWAMessageFromContent,
  generateMessageIDV2,
} from '@whiskeysockets/baileys';

const dbPath = './data/crmdb.db';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA synchronous = NORMAL');
db.exec('PRAGMA busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL,
    chat TEXT NOT NULL,
    sender TEXT,
    timestamp INTEGER,
    data BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat);
  CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender);
  CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);

  CREATE TABLE IF NOT EXISTS nodes (
    id TEXT NOT NULL,
    chat TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at INTEGER DEFAULT (strftime('%s','now')),
    PRIMARY KEY(id, chat)
  );
  CREATE INDEX IF NOT EXISTS idx_nodes_chat ON nodes(chat);
  CREATE INDEX IF NOT EXISTS idx_nodes_id ON nodes(id);
`);

function serializeNode(value) {
  return JSON.stringify(value, (_, v) => {
    if (Buffer.isBuffer(v)) return { type: 'Buffer', data: v.toString('base64') };
    if (v instanceof Uint8Array) return { type: 'Buffer', data: Buffer.from(v).toString('base64') };
    return v;
  });
}

function deserializeNode(value) {
  if (!value) return null;
  return JSON.parse(value, (_, v) => {
    if (v && v.type === 'Buffer') {
      if (typeof v.data === 'string') return Buffer.from(v.data, 'base64');
      if (Array.isArray(v.data)) return Buffer.from(v.data);
    }
    return v;
  });
}

function toBuffer(data) {
  if (!data) return null;
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  return null;
}

function saveMessage(message, chat) {
  if (!message || !chat) return false;
  try {
    const id = message?.key?.id;
    if (!id) return false;
    const encoded = proto.WebMessageInfo.encode(message).finish();
    const stmt = db.prepare(
      'INSERT INTO messages (id, chat, sender, timestamp, data) VALUES (?, ?, ?, ?, ?)',
    );
    stmt.run(
      id,
      chat,
      message.participant || message.key?.participant || null,
      Number(message.messageTimestamp || Math.floor(Date.now() / 1000)),
      Buffer.from(encoded),
    );
    return true;
  } catch {
    return false;
  }
}

function loadMessage(id, chat) {
  if (!id) return null;
  try {
    const row = chat
      ? db.prepare('SELECT data FROM messages WHERE id = ? AND chat = ? ORDER BY rowid DESC LIMIT 1').get(id, chat)
      : db.prepare('SELECT data FROM messages WHERE id = ? ORDER BY rowid DESC LIMIT 1').get(id);
    if (!row?.data) return null;
    const buf = toBuffer(row.data);
    if (!buf) return null;
    return proto.WebMessageInfo.decode(buf);
  } catch {
    return null;
  }
}

function loadMessageById(id) {
  if (!id) return null;
  try {
    const row = db.prepare('SELECT data FROM messages WHERE id = ? ORDER BY rowid DESC LIMIT 1').get(id);
    if (!row?.data) return null;
    const buf = toBuffer(row.data);
    if (!buf) return null;
    return proto.WebMessageInfo.decode(buf);
  } catch {
    return null;
  }
}

function saveNode(id, chat, node) {
  if (!id || !chat || !node) return false;
  try {
    db.prepare(
      `INSERT INTO nodes (id, chat, data) VALUES (?, ?, ?)
       ON CONFLICT(id, chat) DO UPDATE SET data = excluded.data, created_at = strftime('%s','now')`,
    ).run(String(id), String(chat), serializeNode(node));
    return true;
  } catch {
    return false;
  }
}

function loadNode(messageId, jid) {
  if (!messageId) return null;
  try {
    let row = null;
    if (jid) {
      row = db.prepare(
        'SELECT data FROM nodes WHERE id = ? AND chat = ? ORDER BY created_at DESC LIMIT 1',
      ).get(String(messageId), String(jid));
    }
    if (!row?.data) {
      row = db.prepare(
        'SELECT data FROM nodes WHERE id = ? ORDER BY created_at DESC LIMIT 1',
      ).get(String(messageId));
    }
    if (!row?.data) return null;
    return deserializeNode(row.data);
  } catch {
    return null;
  }
}

function saveAdditionalNode(id, chat, content, attrs = {}) {
  if (!id || !chat) return false;
  try {
    const existing = db.prepare(
      'SELECT data FROM nodes WHERE id = ? AND chat = ? ORDER BY created_at DESC LIMIT 1',
    ).get(String(id), String(chat));
    if (existing?.data) {
      const node = deserializeNode(existing.data);
      if (node && typeof node === 'object') {
        node.content = content;
        node.attrs = { ...node.attrs, ...attrs };
        saveNode(id, chat, node);
        return true;
      }
    }
    saveNode(id, chat, {
      tag: 'message',
      attrs: {
        id: String(id),
        from: String(chat),
        t: String(Math.floor(Date.now() / 1000)),
        type: 'text',
        ...attrs,
      },
      content,
    });
    return true;
  } catch {
    return false;
  }
}

function loadAdditionalNode(id, chat) {
  const node = loadNode(id, chat);
  return node?.content ?? null;
}

function hasMessage(id, chat) {
  if (!id) return false;
  try {
    if (chat) {
      return !!db.prepare('SELECT 1 FROM messages WHERE id = ? AND chat = ? LIMIT 1').get(String(id), String(chat));
    }
    return !!db.prepare('SELECT 1 FROM messages WHERE id = ? LIMIT 1').get(String(id));
  } catch {
    return false;
  }
}

function deleteMessage(id, chat) {
  if (!id) return false;
  try {
    if (chat) {
      db.prepare('DELETE FROM messages WHERE id = ? AND chat = ?').run(String(id), String(chat));
      db.prepare('DELETE FROM nodes WHERE id = ? AND chat = ?').run(String(id), String(chat));
      return true;
    }
    db.prepare('DELETE FROM messages WHERE id = ?').run(String(id));
    db.prepare('DELETE FROM nodes WHERE id = ?').run(String(id));
    return true;
  } catch {
    return false;
  }
}

function getMessages(chat, limit = 100) {
  if (!chat) return [];
  try {
    const rows = db.prepare(
      'SELECT rowid, id, chat, sender, timestamp, data FROM messages WHERE chat = ? ORDER BY rowid DESC LIMIT ?',
    ).all(String(chat), Math.max(1, Number(limit) || 100));
    return rows.map((row) => {
      let data = null;
      try {
        const buf = toBuffer(row.data);
        if (buf) data = proto.WebMessageInfo.decode(buf);
      } catch {}
      return {
        rowid: row.rowid, id: row.id, chat: row.chat,
        sender: row.sender, timestamp: row.timestamp, data,
      };
    });
  } catch {
    return [];
  }
}

function getAllMessages(limit = 100) {
  try {
    const rows = db.prepare(
      'SELECT rowid, id, chat, sender, timestamp, data FROM messages ORDER BY rowid DESC LIMIT ?',
    ).all(Math.max(1, Number(limit) || 100));
    return rows.map((row) => {
      let data = null;
      try {
        const buf = toBuffer(row.data);
        if (buf) data = proto.WebMessageInfo.decode(buf);
      } catch {}
      return {
        rowid: row.rowid, id: row.id, chat: row.chat,
        sender: row.sender, timestamp: row.timestamp, data,
      };
    });
  } catch {
    return [];
  }
}

function countMessages() {
  try {
    return Number(db.prepare('SELECT COUNT(*) AS count FROM messages').get()?.count || 0);
  } catch {
    return 0;
  }
}

function cleanup() {
  try {
    const cutoff = Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60;
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM messages WHERE timestamp IS NOT NULL AND timestamp < ?').run(cutoff);
      const limit = Number(global.MESSAGE_CACHE_LIMIT || 0);
      if (limit > 0) {
        db.prepare(
          'DELETE FROM messages WHERE rowid NOT IN (SELECT rowid FROM messages ORDER BY rowid DESC LIMIT ?)',
        ).run(limit);
      }
      db.prepare(
        'DELETE FROM nodes WHERE NOT EXISTS (SELECT 1 FROM messages WHERE messages.id = nodes.id AND messages.chat = nodes.chat)',
      ).run();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch {}
}

function getStats() {
  try {
    const messages = db.prepare(
      'SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(data)), 0) AS size FROM messages',
    ).get();
    const nodes = db.prepare(
      'SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(data)), 0) AS size FROM nodes',
    ).get();
    const dbSize = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const walSize = fs.existsSync(`${dbPath}-wal`) ? fs.statSync(`${dbPath}-wal`).size : 0;
    const shmSize = fs.existsSync(`${dbPath}-shm`) ? fs.statSync(`${dbPath}-shm`).size : 0;
    const fmt = (bytes) => {
      if (!bytes) return '0 B';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let v = Number(bytes);
      let i = 0;
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
      return `${v.toFixed(2)} ${units[i]}`;
    };
    return {
      messages: {
        count: Number(messages?.count || 0),
        size: Number(messages?.size || 0),
        sizeHuman: fmt(messages?.size || 0),
      },
      nodes: {
        count: Number(nodes?.count || 0),
        size: Number(nodes?.size || 0),
        sizeHuman: fmt(nodes?.size || 0),
      },
      files: {
        db: fmt(dbSize), wal: fmt(walSize),
        shm: fmt(shmSize), total: fmt(dbSize + walSize + shmSize),
      },
    };
  } catch {
    return {
      messages: { count: 0, size: 0, sizeHuman: '0 B' },
      nodes: { count: 0, size: 0, sizeHuman: '0 B' },
      files: { db: '0 B', wal: '0 B', shm: '0 B', total: '0 B' },
    };
  }
}

function loadFullMessage(id, chat) {
  const node = loadNode(id, chat);
  return {
    message: loadMessage(id, chat),
    additionalNode: node?.content ?? null,
  };
}

function persist(message, id, jid, options) {
  queueMicrotask(() => {
    try {
      saveMessage(proto.WebMessageInfo.fromObject(message), jid);
      saveAdditionalNode(id, jid, options.additionalNodes || [], {
        t: String(Math.floor(Date.now() / 1000)),
        ...options.additionalAttributes,
      });
    } catch {}
  });
}

if (!global.__crmStoreBoundConns) {
  global.__crmStoreBoundConns = new WeakSet();
}

function bind(conn) {
  if (!conn) return conn;
  if (global.__crmStoreBoundConns.has(conn)) return conn;
  global.__crmStoreBoundConns.add(conn);

  conn.ev.on('messages.upsert', ({ messages }) => {
    try {
      for (const message of messages || []) {
        if (!message?.key?.id) continue;
        const chat = message.key.remoteJid;
        if (!chat) continue;
        saveMessage(message, chat);
      }
    } catch {}
  });

  conn.ws.on('CB:message', (node) => {
    try {
      const id = node?.attrs?.id;
      if (!id) return;
      const chat = node?.attrs?.from || node?.attrs?.recipient || node?.attrs?.participant;
      if (!chat) return;
      saveNode(id, chat, node);
    } catch {}
  });

  if (typeof conn.sendMessage === 'function' && !conn.sendMessage.__crmStorePatched) {
    const originalSendMessage = conn.sendMessage.bind(conn);
    const patched = async (jid, content, options = {}) => {
      const messageId = options.messageId || generateMessageIDV2();
      const generated = await generateWAMessage(jid, content, {
        ...options, messageId,
        userJid: conn.user?.id,
        upload: conn.waUploadToServer,
      });
      const sent = await originalSendMessage(jid, content, { ...options, messageId });
      persist(generated.message, messageId, jid, options);
      return sent;
    };
    patched.__crmStorePatched = true;
    conn.sendMessage = patched;
  }

  if (typeof conn.relayMessage === 'function' && !conn.relayMessage.__crmStorePatched) {
    const originalRelay = conn.relayMessage.bind(conn);
    const patched = async (jid, content, options = {}) => {
      const messageId = options.messageId || generateMessageIDV2();
      const generated = generateWAMessageFromContent(jid, content, {
        ...options, messageId,
        userJid: conn.user?.id,
        upload: conn.waUploadToServer,
      });
      const result = originalRelay(jid, content, { ...options, messageId });
      persist(generated, messageId, jid, options);
      return result;
    };
    patched.__crmStorePatched = true;
    conn.relayMessage = patched;
  }

  return conn;
}

if (!global.__crmStoreCleanupTimer) {
  let lastCleanup = 0;
  global.__crmStoreCleanupTimer = setInterval(() => {
    const now = Date.now();
    if (now - lastCleanup < 60 * 60 * 1000) return;
    lastCleanup = now;
    cleanup();
    try { db.exec('PRAGMA wal_checkpoint(PASSIVE)'); } catch {}
  }, 60 * 1000);
}

export {
  db, bind, saveMessage, loadMessage, loadMessageById,
  saveNode, loadNode, saveAdditionalNode, loadAdditionalNode,
  hasMessage, deleteMessage, getMessages, getAllMessages,
  countMessages, cleanup, getStats, loadFullMessage,
};

export default {
  db, bind, saveMessage, loadMessage, loadMessageById,
  saveNode, loadNode, saveAdditionalNode, loadAdditionalNode,
  hasMessage, deleteMessage, getMessages, getAllMessages,
  countMessages, cleanup, getStats, loadFullMessage,
};