import { LRUCache } from 'lru-cache';

export function createBufferCache({
  max = 100,
  maxSize = 50 * 1024 * 1024,
  ttl = 10 * 60 * 1000,
} = {}) {
  return new LRUCache({
    max,
    maxSize,
    sizeCalculation: (v) => (v?.length || 0),
    ttl,
  });
}

export const mediaCache = createBufferCache();
export const textCache = new LRUCache({ max: 500, ttl: 5 * 60 * 1000 });