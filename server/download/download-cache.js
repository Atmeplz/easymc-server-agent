/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * TTL cache with LRU eviction.
 * - Entries expire lazily after ttlMs.
 * - At most maxEntries entries are kept; the least recently used is evicted.
 * - wrap() caches the in-flight promise but never caches rejections,
 *   so a failed load is retried on the next call instead of serving a
 *   stale rejection for the whole TTL.
 */
class DownloadCache {
  constructor(ttlMs = 5 * 60 * 1000, maxEntries = 200) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.entries = new Map();
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > this.ttlMs) {
      this.entries.delete(key);
      return null;
    }
    // Refresh recency: Map preserves insertion order, so re-insert.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key, value) {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, { value, createdAt: Date.now() });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
    }
    return value;
  }

  wrap(key, loader) {
    const cached = this.get(key);
    if (cached) return cached;
    const promise = Promise.resolve().then(loader);
    this.set(key, promise);
    promise.catch(() => {
      // Evict only if this exact promise is still the cached one.
      if (this.entries.get(key)?.value === promise) {
        this.entries.delete(key);
      }
    });
    return promise;
  }
}

module.exports = DownloadCache;
