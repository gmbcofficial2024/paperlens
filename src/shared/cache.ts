import type { CacheEntry, CacheIndex } from "./types";

const CACHE_PREFIX = "paperlens_cache_";
const INDEX_KEY = "paperlens_cache_index";
// Leave room for settings and index growth in the shared local quota.
const RESERVE = 512 * 1024;
const TARGET = 8 * 1024 * 1024;

// Simple async mutex for cache operations
let cacheLock: Promise<void> = Promise.resolve();

function withCacheLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = cacheLock;
  let resolve: () => void;
  cacheLock = new Promise<void>((r) => { resolve = r; });
  return prev.then(fn).finally(() => resolve!());
}

export async function hashText(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function getIndex(): Promise<CacheIndex> {
  const raw = await chrome.storage.local.get([INDEX_KEY]);
  return raw[INDEX_KEY] ?? { entries: [] };
}

async function setIndex(index: CacheIndex): Promise<void> {
  await chrome.storage.local.set({ [INDEX_KEY]: index });
}

export async function getCached(hash: string): Promise<CacheEntry | null> {
  return withCacheLock(async () => {
    const key = CACHE_PREFIX + hash;
    const raw = await chrome.storage.local.get([key]);
    const entry = raw[key] as CacheEntry | undefined;
    if (!entry) return null;

    // Touch timestamp (LRU)
    entry.timestamp = Date.now();
    await chrome.storage.local.set({ [key]: entry });

    const index = await getIndex();
    const idx = index.entries.findIndex((e) => e.hash === hash);
    if (idx >= 0) {
      index.entries[idx].timestamp = entry.timestamp;
      await setIndex(index);
    }

    return entry;
  });
}

export async function putCached(entry: CacheEntry): Promise<void> {
  return withCacheLock(async () => {
    const key = CACHE_PREFIX + entry.hash;
    entry.timestamp = Date.now();
    const store = chrome.storage.local;
    entry.size = new TextEncoder().encode(JSON.stringify(entry)).byteLength + key.length + 16;
    const limit = Math.min(TARGET, (store.QUOTA_BYTES || 10 * 1024 * 1024) - RESERVE);
    if (entry.size > limit) throw new Error("Translation exceeds the cache budget.");
    const index = await getIndex();
    const prior = index.entries.find(e => e.hash === entry.hash);
    const remaining = index.entries.filter(e => e.hash !== entry.hash).sort((a, b) => a.timestamp - b.timestamp);
    const bytes = await store.getBytesInUse(null);
    const replaced = prior ? await store.getBytesInUse(key) : 0;
    let projected = bytes - replaced + entry.size + 256;
    const remove: string[] = [];
    while (projected > limit && remaining.length) {
      const oldest = remaining.shift()!;
      remove.push(CACHE_PREFIX + oldest.hash);
      projected -= oldest.size;
    }
    if (remove.length) {
      await store.remove(remove);
      await setIndex({ entries: prior ? [...remaining, prior] : remaining });
    }
    const save = () => store.set({
      [key]: entry,
      [INDEX_KEY]: {entries: [...remaining, {hash: entry.hash, timestamp: entry.timestamp, size: entry.size}]},
    });
    try {
      await save();
    } catch (error) {
      if (!/quota/i.test(String(error)) || !remaining.length) throw error;
      // An older index may underestimate bytes or another writer may have raced.
      await store.remove(CACHE_PREFIX + remaining.shift()!.hash);
      await setIndex({ entries: prior ? [...remaining, prior] : remaining });
      await save();
    }
  });
}

export async function clearCache(): Promise<void> {
  return withCacheLock(async () => {
    const index = await getIndex();
    const keys = index.entries.map((e) => CACHE_PREFIX + e.hash);
    keys.push(INDEX_KEY);
    await chrome.storage.local.remove(keys);
  });
}
