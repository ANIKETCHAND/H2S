export interface ExpiringCacheEntry {
  expiresAt: number;
}

/**
 * Bounded in-memory TTL map that discards expired entries on read and evicts
 * oldest entries cleanly once `maxEntries` is reached, preventing memory growth.
 */
export class BoundedTtlMap<K, V extends ExpiringCacheEntry> extends Map<K, V> {
  private readonly maxEntries: number;

  constructor(maxEntries = 250) {
    super();
    this.maxEntries = Math.max(1, maxEntries);
  }

  override get(key: K): V | undefined {
    const entry = super.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      super.delete(key);
      return undefined;
    }
    return entry;
  }

  override set(key: K, value: V): this {
    if (super.has(key)) {
      super.delete(key);
    } else if (super.size >= this.maxEntries) {
      const now = Date.now();
      for (const [k, v] of super.entries()) {
        if (v.expiresAt <= now) {
          super.delete(k);
        }
      }
      while (super.size >= this.maxEntries) {
        const oldestKey = super.keys().next().value;
        if (oldestKey === undefined) break;
        super.delete(oldestKey);
      }
    }
    return super.set(key, value);
  }
}
