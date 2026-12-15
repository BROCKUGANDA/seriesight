/**
 * In-memory, TTL-aware LRU cache for server-side data that is safe to reuse
 * across requests within a single process.
 *
 * Design notes:
 *  - Keys are strings; values are arbitrary JSON-serialisable objects.
 *  - Each entry carries an expiry (ms epoch). Expired entries are evicted lazily
 *    on read and proactively by a small sweeper on write when the store is full.
 *  - Capacity is bounded (default 512 entries) so a misbehaving caller cannot
 *    grow memory without limit.
 *  - This cache is process-local and is NOT shared across instances; callers
 *    must treat it as a performance hint, never as a source of truth.
 *  - Sensitive or workspace-private payloads must NOT be stored here unless the
 *    key includes a stable workspace scope.
 */
export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  /** Last access time (ms epoch) used for LRU eviction. */
  lastAccess: number;
}

export interface CacheOptions {
  /** Maximum number of entries before LRU eviction. Default 512. */
  capacity?: number;
  /** Default TTL in milliseconds. Default 60_000. */
  defaultTtlMs?: number;
}

export class TtlCache<T = unknown> {
  private store = new Map<string, CacheEntry<T>>();
  private counter = 0;
  private readonly capacity: number;
  private readonly defaultTtlMs: number;

  constructor(options: CacheOptions = {}) {
    this.capacity = Math.max(1, options.capacity ?? 512);
    this.defaultTtlMs = Math.max(1, options.defaultTtlMs ?? 60_000);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    entry.lastAccess = ++this.counter;
    return entry.value;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, value: T, ttlMs?: number): void {
    const now = Date.now();
    const ttl = ttlMs ?? this.defaultTtlMs;
    // Evict expired entries first, then LRU if still over capacity.
    if (this.store.size >= this.capacity && !this.store.has(key)) {
      this.evict(now);
    }
    this.store.set(key, { value, expiresAt: now + ttl, lastAccess: ++this.counter });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  /** Number of live (non-expired) entries. */
  size(): number {
    const now = Date.now();
    let n = 0;
    for (const e of this.store.values()) if (e.expiresAt > now) n++;
    return n;
  }

  private evict(now: number): void {
    // First drop expired.
    for (const [k, v] of this.store) {
      if (v.expiresAt <= now) this.store.delete(k);
    }
    if (this.store.size < this.capacity) return;
    // Then drop least-recently-used.
    let oldestKey: string | null = null;
    let oldestAccess = Infinity;
    for (const [k, v] of this.store) {
      if (v.lastAccess < oldestAccess) {
        oldestAccess = v.lastAccess;
        oldestKey = k;
      }
    }
    if (oldestKey !== null) this.store.delete(oldestKey);
  }
}

/** Process-wide singleton for Data Dragon style static metadata. */
export const staticDataCache = new TtlCache<unknown>({ capacity: 64, defaultTtlMs: 5 * 60_000 });

/** Build a stable cache key from a prefix and a small record of parameters. */
export function cacheKey(prefix: string, params: Record<string, unknown> = {}): string {
  const parts = Object.keys(params)
    .sort()
    .map((k) => `${k}=${String(params[k] ?? "")}`)
    .join("&");
  return parts ? `${prefix}?${parts}` : prefix;
}
