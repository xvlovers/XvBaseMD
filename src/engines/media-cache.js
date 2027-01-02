const cache = new Map();
const inflight = new Map();
const DEFAULT_TTL = 12 * 60 * 60 * 1000;
const MAX_ENTRIES = 200;

export async function getOrPrepareMedia(sock, key, prepareFn, ttlMs = DEFAULT_TTL) {
  const entry = cache.get(key);
  if (entry && entry.sock === sock && entry.expiresAt > Date.now()) {
    cache.delete(key);
    cache.set(key, entry);
    return entry.media;
  }

  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const promise = (async () => {
    try {
      const media = await prepareFn();
      cache.set(key, { sock, media, expiresAt: Date.now() + ttlMs });
      while (cache.size > MAX_ENTRIES) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
      }
      return media;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}

export function invalidate(key) {
  cache.delete(key);
  inflight.delete(key);
}

export function clearAll() {
  cache.clear();
  inflight.clear();
}

export function stats() {
  return { size: cache.size, inflight: inflight.size };
}