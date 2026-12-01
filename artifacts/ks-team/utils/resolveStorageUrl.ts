import { API_BASE } from "./apiBase";

const urlCache = new Map<string, { url: string; expiry: number }>();
const CACHE_TTL = 50 * 60 * 1000;

let batchQueue: string[] = [];
let batchTimer: ReturnType<typeof setTimeout> | null = null;
let batchResolvers = new Map<string, ((url: string) => void)[]>();

function buildObjectPath(path: string): string | null {
  if (!path) return null;
  if (path.startsWith("http") || path.startsWith("data:")) return null;
  if (path.startsWith("/objects/")) return path;
  return `/objects/${path.replace(/^\/+/, "")}`;
}

function flushBatch() {
  const paths = [...new Set(batchQueue)];
  const resolvers = new Map(batchResolvers);
  batchQueue = [];
  batchResolvers = new Map();
  batchTimer = null;

  if (paths.length === 0) return;

  if (paths.length === 1) {
    const p = paths[0];
    fetch(`${API_BASE}/api/storage/resolve-url?path=${encodeURIComponent(p)}`)
      .then(r => r.json())
      .then(data => {
        if (data.url) {
          urlCache.set(p, { url: data.url, expiry: Date.now() + CACHE_TTL });
          resolvers.get(p)?.forEach(fn => fn(data.url));
        } else {
          const fallback = `${API_BASE}/api/storage${p}`;
          resolvers.get(p)?.forEach(fn => fn(fallback));
        }
      })
      .catch(() => {
        const fallback = `${API_BASE}/api/storage${paths[0]}`;
        resolvers.get(paths[0])?.forEach(fn => fn(fallback));
      });
    return;
  }

  fetch(`${API_BASE}/api/storage/resolve-urls`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paths }),
  })
    .then(r => r.json())
    .then(data => {
      const urls = data.urls || {};
      for (const p of paths) {
        const url = urls[p] || `${API_BASE}/api/storage${p}`;
        if (urls[p]) {
          urlCache.set(p, { url: urls[p], expiry: Date.now() + CACHE_TTL });
        }
        resolvers.get(p)?.forEach(fn => fn(url));
      }
    })
    .catch(() => {
      for (const p of paths) {
        const fallback = `${API_BASE}/api/storage${p}`;
        resolvers.get(p)?.forEach(fn => fn(fallback));
      }
    });
}

export function resolveStorageUrlSync(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http") || path.startsWith("data:")) return path;
  const objectPath = buildObjectPath(path);
  if (!objectPath) return path;

  const cached = urlCache.get(objectPath);
  if (cached && cached.expiry > Date.now()) return cached.url;

  return `${API_BASE}/api/storage${objectPath}`;
}

export async function resolveStorageUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith("http") || path.startsWith("data:")) return path;
  const objectPath = buildObjectPath(path);
  if (!objectPath) return path;

  const cached = urlCache.get(objectPath);
  if (cached && cached.expiry > Date.now()) return cached.url;

  return new Promise<string>((resolve) => {
    if (!batchResolvers.has(objectPath)) {
      batchResolvers.set(objectPath, []);
    }
    batchResolvers.get(objectPath)!.push(resolve);

    if (!batchQueue.includes(objectPath)) {
      batchQueue.push(objectPath);
    }

    if (batchTimer) clearTimeout(batchTimer);
    batchTimer = setTimeout(flushBatch, 30);
  });
}
