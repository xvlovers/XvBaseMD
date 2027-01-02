// In-memory cache pesan masuk (FIFO).
// Alasan: quotedMessage dari WA kehilangan media data (url/directPath/mediaKey).
const DEFAULT_MAX = 1000;

export class MessageStore {
  constructor(maxEntries = DEFAULT_MAX) {
    this.maxEntries = maxEntries;
    this.byKey = new Map();  // `${remoteJid}:${id}` -> message
    this.byId = new Map();   // id -> message
  }

  put(m) {
    const id = m?.key?.id;
    if (!id || !m.message) return;
    const rj = m.key.remoteJid || '';
    this.byKey.set(`${rj}:${id}`, m);
    this.byId.set(id, m);
    while (this.byId.size > this.maxEntries) {
      const oldestId = this.byId.keys().next().value;
      const oldest = this.byId.get(oldestId);
      this.byId.delete(oldestId);
      if (oldest) this.byKey.delete(`${oldest.key?.remoteJid || ''}:${oldestId}`);
    }
  }

  get(remoteJid, id) {
    if (!id) return null;
    return this.byKey.get(`${remoteJid || ''}:${id}`) || this.byId.get(id) || null;
  }

  get size() { return this.byId.size; }
}