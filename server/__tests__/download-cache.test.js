/*
 * AI maintenance note: Keep all code comments in English.
 */
// Tests for server/download/download-cache.js (TTL + LRU + no cached
// rejections) and download-queue.js (bounded item list).
import { describe, it, expect, vi } from 'vitest';

const DownloadCache = require('../download/download-cache');
const DownloadQueue = require('../download/download-queue');

describe('DownloadCache', () => {
  it('stores and returns values within the TTL', () => {
    const cache = new DownloadCache(1000);
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
  });

  it('expires entries after the TTL', () => {
    vi.useFakeTimers();
    try {
      const cache = new DownloadCache(500);
      cache.set('a', 1);
      vi.advanceTimersByTime(600);
      expect(cache.get('a')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('evicts the least recently used entry beyond maxEntries', () => {
    const cache = new DownloadCache(60000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // refresh 'a', making 'b' the LRU entry
    cache.set('c', 3);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBeNull();
    expect(cache.get('c')).toBe(3);
  });

  it('wrap caches the in-flight promise', async () => {
    const cache = new DownloadCache(60000);
    let calls = 0;
    const loader = () => { calls += 1; return 'value'; };
    const [r1, r2] = await Promise.all([cache.wrap('k', loader), cache.wrap('k', loader)]);
    expect(r1).toBe('value');
    expect(r2).toBe('value');
    expect(calls).toBe(1);
  });

  it('does not cache rejections — the next call retries', async () => {
    const cache = new DownloadCache(60000);
    let calls = 0;
    const loader = () => {
      calls += 1;
      if (calls === 1) throw new Error('boom');
      return 'recovered';
    };
    await expect(cache.wrap('k', loader)).rejects.toThrow('boom');
    // Let the internal catch handler run.
    await new Promise(r => setTimeout(r, 0));
    await expect(cache.wrap('k', loader)).resolves.toBe('recovered');
    expect(calls).toBe(2);
  });
});

describe('DownloadQueue bounds', () => {
  it('trims the oldest finished items beyond the cap', () => {
    const q = new DownloadQueue();
    // Silence event listeners overhead — none registered by default.
    for (let i = 0; i < 120; i += 1) {
      const item = q.create({ name: `f${i}` });
      q.complete(item.id);
    }
    expect(q.items.length).toBe(100);
    // Newest items must be retained.
    expect(q.items[0].name).toBe('f119');
    expect(q.items.some(item => item.name === 'f99')).toBe(true);
  });

  it('never evicts active items', () => {
    const q = new DownloadQueue();
    const active = q.create({ name: 'active-one' });
    for (let i = 0; i < 120; i += 1) {
      const item = q.create({ name: `done-${i}` });
      q.complete(item.id);
    }
    expect(q.items.length).toBe(100);
    expect(q.items.some(item => item.id === active.id)).toBe(true);
  });
});
