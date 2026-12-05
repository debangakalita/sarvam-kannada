// Small in-memory LRU cache with TTL. Lives for the life of the server process,
// so it resets on every deploy / Render spin-down. That's fine: it's here to
// skip repeat calls to Sarvam and Gemini while the server is warm.
export function createCache({ max = 500, ttlMs = 24 * 60 * 60 * 1000 } = {}) {
  const store = new Map();

  function get(key) {
    const entry = store.get(key);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      store.delete(key);
      return undefined;
    }
    // Refresh recency: Map keeps insertion order, so re-insert at the end.
    store.delete(key);
    store.set(key, entry);
    return entry.value;
  }

  function set(key, value) {
    if (store.has(key)) store.delete(key);
    store.set(key, { value, expires: Date.now() + ttlMs });
    while (store.size > max) {
      store.delete(store.keys().next().value);
    }
  }

  return { get, set, get size() { return store.size; } };
}

// Wraps an async function so that identical calls share one cached result and
// concurrent identical calls share one in-flight promise. Failures are not cached.
export function cached(cache, keyFn, fn) {
  const inFlight = new Map();

  return async (...args) => {
    const key = keyFn(...args);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (inFlight.has(key)) return inFlight.get(key);

    const promise = (async () => {
      try {
        const value = await fn(...args);
        cache.set(key, value);
        return value;
      } finally {
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, promise);
    return promise;
  };
}

// Runs fn over items with at most `limit` in flight, keeping result order.
export async function mapWithLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
}
