const memoryCache = new Map();
const inFlightRequests = new Map();
const retryAfter = new Map();

export function getCached(key) {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    return { value: entry.value, stale: true, cachedAt: entry.cachedAt };
  }
  return { value: entry.value, stale: false, cachedAt: entry.cachedAt };
}

export function setCached(key, value, ttlMs = 30000) {
  const now = Date.now();
  memoryCache.set(key, {
    value,
    cachedAt: now,
    expiresAt: now + Math.max(1000, ttlMs)
  });
}

export async function dedupedFetch(key, fetcher, ttlMs = 30000) {
  const cached = getCached(key);
  if (cached && !cached.stale) {
    return { data: cached.value, fromCache: true, stale: false, cachedAt: cached.cachedAt };
  }
  if (cached && (retryAfter.get(key) || 0) > Date.now()) {
    return { data: cached.value, fromCache: true, stale: true, cachedAt: cached.cachedAt };
  }

  if (inFlightRequests.has(key)) {
    const data = await inFlightRequests.get(key);
    return { data, fromCache: false, stale: false, cachedAt: Date.now() };
  }

  const promise = (async () => {
    try {
      const data = await fetcher();
      setCached(key, data, ttlMs);
      return data;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, promise);

  try {
    const data = await promise;
    retryAfter.delete(key);
    return { data, fromCache: false, stale: false, cachedAt: Date.now() };
  } catch (err) {
    retryAfter.set(key, Date.now() + Math.max(1000, ttlMs));
    if (cached) {
      return { data: cached.value, fromCache: true, stale: true, cachedAt: cached.cachedAt, error: err };
    }
    throw err;
  }
}