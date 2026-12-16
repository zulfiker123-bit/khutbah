const DB_NAME = 'khutbatu_zulfikar_pdf_db';
const DB_VERSION = 1;
const STORE_NAME = 'pdfFiles';

interface StoredPdfRecord {
  id: string;
  blob: Blob;
  fileName: string;
  fileSize: number;
  savedAtMs: number;
}

// In-memory session fallback when IndexedDB is unavailable or exceeds device quota
const sessionPdfBlobs = new Map<string, Blob>();

let dbPromise: Promise<IDBDatabase> | null = null;

export function isPdfStorageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openPdfDb(): Promise<IDBDatabase> {
  if (!isPdfStorageAvailable()) {
    return Promise.reject(new Error('INDEXEDDB_UNAVAILABLE'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('INDEXEDDB_OPEN_FAILED'));
      };
      request.onblocked = () => {
        dbPromise = null;
        reject(new Error('INDEXEDDB_BLOCKED'));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });

  return dbPromise;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message) : '';
  return name === 'QuotaExceededError' || /quota/i.test(message);
}

export type SavePdfBlobResult =
  | { ok: true; persisted: true }
  | { ok: true; persisted: false; reason: 'quota' | 'unavailable' | 'error' };

export async function savePdfBlob(
  id: string,
  blob: Blob,
  fileName: string
): Promise<SavePdfBlobResult> {
  // Always keep a session copy so the user can read immediately even if disk caching fails
  sessionPdfBlobs.set(id, blob);

  if (!isPdfStorageAvailable()) {
    return { ok: true, persisted: false, reason: 'unavailable' };
  }

  try {
    const db = await openPdfDb();
    const record: StoredPdfRecord = {
      id,
      blob,
      fileName,
      fileSize: blob.size,
      savedAtMs: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('INDEXEDDB_WRITE_FAILED'));
      tx.onabort = () => reject(tx.error || new Error('INDEXEDDB_WRITE_ABORTED'));
      tx.objectStore(STORE_NAME).put(record);
    });
    return { ok: true, persisted: true };
  } catch (err) {
    return {
      ok: true,
      persisted: false,
      reason: isQuotaError(err) ? 'quota' : 'error',
    };
  }
}

export async function loadPdfBlob(id: string): Promise<Blob | null> {
  const cached = sessionPdfBlobs.get(id);
  if (cached) return cached;

  if (!isPdfStorageAvailable()) return null;

  try {
    const db = await openPdfDb();
    const record = await new Promise<StoredPdfRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredPdfRecord | undefined);
      req.onerror = () => reject(req.error || new Error('INDEXEDDB_READ_FAILED'));
    });
    if (record?.blob instanceof Blob) {
      sessionPdfBlobs.set(id, record.blob);
      return record.blob;
    }
    return null;
  } catch {
    return null;
  }
}

export async function deletePdfBlob(id: string): Promise<void> {
  sessionPdfBlobs.delete(id);
  if (!isPdfStorageAvailable()) return;

  try {
    const db = await openPdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('INDEXEDDB_DELETE_FAILED'));
      tx.objectStore(STORE_NAME).delete(id);
    });
  } catch {
    // Ignore cleanup failure
  }
}

export async function listStoredPdfIds(): Promise<Set<string>> {
  const ids = new Set<string>(sessionPdfBlobs.keys());
  if (!isPdfStorageAvailable()) return ids;

  try {
    const db = await openPdfDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('INDEXEDDB_KEYS_FAILED'));
    });
    for (const key of keys) {
      if (typeof key === 'string') ids.add(key);
    }
  } catch {
    // Ignore and return session keys
  }
  return ids;
}
