import { Platform } from "react-native";

const DB_NAME = "ks_team_apk_store";
const DB_VERSION = 1;
const STORE_NAME = "apk_files";

export interface StoredApk {
  id: number;
  name: string;
  appId: number;
  size: number;
  blobUrl?: string;
  storedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== "web" || typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "appId" });
        store.createIndex("storedAt", "storedAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveApk(appId: number, appName: string, blob: Blob): Promise<StoredApk> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const entry: StoredApk & { blob: Blob } = {
      appId,
      id: appId,
      name: appName,
      size: blob.size,
      storedAt: Date.now(),
      blob,
    };
    const req = store.put(entry);
    req.onsuccess = () => resolve({ appId, id: appId, name: appName, size: blob.size, storedAt: entry.storedAt });
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getApkBlob(appId: number): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(appId);
    req.onsuccess = () => {
      const result = req.result as (StoredApk & { blob?: Blob }) | undefined;
      resolve(result?.blob || null);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getAllStoredApks(): Promise<StoredApk[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result || []).map((item: StoredApk & { blob?: Blob }) => ({
        appId: item.appId,
        id: item.id,
        name: item.name,
        size: item.size,
        storedAt: item.storedAt,
      }));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function deleteStoredApk(appId: number): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(appId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function isApkStored(appId: number): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.count(appId);
    req.onsuccess = () => resolve(req.result > 0);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export function installApkFromBlob(blob: Blob, fileName: string): void {
  if (Platform.OS !== "web") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".apk") ? fileName : `${fileName}.apk`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
