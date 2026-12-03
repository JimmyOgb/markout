interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalCache = globalThis as unknown as {
  __markoutCache?: Map<string, CacheEntry<unknown>>;
};

function getStore(): Map<string, CacheEntry<unknown>> {
  if (!globalCache.__markoutCache) {
    globalCache.__markoutCache = new Map();
  }
  return globalCache.__markoutCache;
}

export async function getOrFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<{ data: T; cached: boolean }> {
  const store = getStore();
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;

  if (existing && existing.expiresAt > now) {
    return { data: existing.value, cached: true };
  }

  const value = await fetcher();
  store.set(key, { value, expiresAt: now + ttlMs });
  return { data: value, cached: false };
}
