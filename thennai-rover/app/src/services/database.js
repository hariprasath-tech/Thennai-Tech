/**
 * Local-first storage for Thennai Rover (IndexedDB with localStorage fallback).
 * Works completely offline for drive telemetry, work-hour logs, and sync queue.
 */

const DB_NAME = 'thennai_rover_local_db';
const DB_VERSION = 1;
const STORES = ['sync_queue', 'work_logs', 'rover_events', 'assistant_history'];

let dbPromise = null;

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function openDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        STORES.forEach((storeName) => {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readFallbackStore(storeName) {
  try {
    const raw = window.localStorage.getItem(`thennai_db_${storeName}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackStore(storeName, items) {
  try {
    window.localStorage.setItem(`thennai_db_${storeName}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

async function getAllFromStore(storeName) {
  const db = await openDb();
  if (!db) {
    return readFallbackStore(storeName);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve(readFallbackStore(storeName));
    } catch {
      resolve(readFallbackStore(storeName));
    }
  });
}

async function putInStore(storeName, item) {
  const db = await openDb();
  if (!db) {
    const existing = readFallbackStore(storeName).filter((x) => x.id !== item.id);
    existing.push(item);
    writeFallbackStore(storeName, existing);
    return item;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => {
        const existing = readFallbackStore(storeName).filter((x) => x.id !== item.id);
        existing.push(item);
        writeFallbackStore(storeName, existing);
        resolve(item);
      };
    } catch {
      resolve(item);
    }
  });
}

async function deleteFromStore(storeName, id) {
  const db = await openDb();
  if (!db) {
    const next = readFallbackStore(storeName).filter((x) => x.id !== id);
    writeFallbackStore(storeName, next);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// Sync queue operations (oldest first)
export async function enqueueSyncItem({ type, payload }) {
  const item = {
    id: createId(),
    type,
    payload,
    createdAt: Date.now(),
    attempts: 0,
    nextRetryAt: 0,
    lastError: '',
  };
  await putInStore('sync_queue', item);
  return item;
}

export async function getSyncQueue() {
  const items = await getAllFromStore('sync_queue');
  return items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function getPendingSyncCount() {
  const items = await getSyncQueue();
  return items.length;
}

export async function updateSyncItem(id, patch) {
  const items = await getSyncQueue();
  const target = items.find((item) => item.id === id);
  if (!target) return null;
  const updated = { ...target, ...patch };
  await putInStore('sync_queue', updated);
  return updated;
}

export async function removeSyncItem(id) {
  await deleteFromStore('sync_queue', id);
}

// Local work-hour, battery, and cutter logs (always works offline)
export async function saveWorkLog(entry) {
  const item = {
    id: createId(),
    createdAt: Date.now(),
    synced: false,
    ...entry,
  };
  await putInStore('work_logs', item);
  return item;
}

export async function markWorkLogSynced(id) {
  const items = await getAllFromStore('work_logs');
  const target = items.find((item) => item.id === id);
  if (!target) return;
  await putInStore('work_logs', { ...target, synced: true });
}

export async function getWorkLogs() {
  const items = await getAllFromStore('work_logs');
  return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Local rover drive / STOP / cutter / battery events (always works offline)
export async function saveRoverEvent(event) {
  const item = {
    id: createId(),
    createdAt: Date.now(),
    ...event,
  };
  await putInStore('rover_events', item);
  return item;
}

export async function getRoverEvents(limit = 20) {
  const items = await getAllFromStore('rover_events');
  return items
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, limit);
}

// Local assistant Q&A cache
export async function saveAssistantNote(entry) {
  const item = {
    id: createId(),
    createdAt: Date.now(),
    ...entry,
  };
  await putInStore('assistant_history', item);
  return item;
}

export async function getAssistantNotes() {
  const items = await getAllFromStore('assistant_history');
  return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
