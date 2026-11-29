import { describe, it, expect, vi, afterEach } from 'vitest';
import { BoundedTtlCache } from '../server';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AI result cache bounds', () => {
  it('holds at most maxEntries results, evicting the oldest first', () => {
    const cache = new BoundedTtlCache<number>(3);
    const exp = Date.now() + 60_000;
    for (let i = 0; i < 10; i++) cache.set(`k${i}`, { data: i, exp });
    expect(cache.size).toBe(3);
    expect(cache.get('k0')).toBeUndefined();
    expect(cache.get('k6')).toBeUndefined();
    expect([7, 8, 9].map((i) => cache.get(`k${i}`)?.data)).toEqual([7, 8, 9]);
  });

  it('deletes expired entries instead of keeping them', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const cache = new BoundedTtlCache<string>(10);
    cache.set('a', { data: 'A', exp: 1_000_000 + 1000 });
    cache.set('b', { data: 'B', exp: 1_000_000 + 1000 });
    now.mockReturnValue(1_000_000 + 1000);
    cache.set('c', { data: 'C', exp: 1_000_000 + 2000 });
    expect(cache.size).toBe(1);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')?.data).toBe('C');
    now.mockReturnValue(1_000_000 + 2000);
    expect(cache.get('c')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('stores a fixed-size digest rather than the request-sized key', () => {
    const cache = new BoundedTtlCache<string>(10);
    const longKey = `fleet_V1_${'P0'.repeat(45_000)}_c90_s15_p100_l50`;
    cache.set(longKey, { data: 'ok', exp: Date.now() + 60_000 });
    expect(cache.get(longKey)?.data).toBe('ok');
    expect(cache.get(`${longKey}x`)).toBeUndefined();
    const storedKeys = [...(cache as any).entries.keys()] as string[];
    expect(storedKeys).toHaveLength(1);
    expect(storedKeys[0]).toHaveLength(64);
  });
});
