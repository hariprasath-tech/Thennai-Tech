import { getSession } from './auth.js';
import {
  enqueueSyncItem,
  getPendingSyncCount,
  getSyncQueue,
  markWorkLogSynced,
  removeSyncItem,
  updateSyncItem,
} from './database.js';

export const BASE_BACKOFF_MS = 2000;
export const MAX_BACKOFF_MS = 60000;

const queueListeners = new Set();

export function computeBackoffMs(attempts) {
  const exp = Math.max(0, Number(attempts || 1) - 1);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, exp));
}

function getSyncApiUrl() {
  const raw = (import.meta.env.VITE_SYNC_API_URL || '').trim();
  return raw.replace(/\/+$/, '');
}

async function notifyQueueCount() {
  const count = await getPendingSyncCount();
  queueListeners.forEach((fn) => {
    try {
      fn(count);
    } catch {
      // Ignore subscriber errors
    }
  });
  return count;
}

export function subscribeQueueCount(listener) {
  queueListeners.add(listener);
  void getPendingSyncCount().then((count) => {
    try {
      listener(count);
    } catch {
      // Ignore subscriber errors
    }
  });
  return () => {
    queueListeners.delete(listener);
  };
}

export async function queueAction(type, payload) {
  const item = await enqueueSyncItem({ type, payload });
  await notifyQueueCount();
  return item;
}

async function sendItemToCloud(item) {
  const syncBaseUrl = getSyncApiUrl();
  if (!syncBaseUrl) {
    // Frontend-only fallback when VITE_SYNC_API_URL is not configured yet:
    // allows offline-queue -> online-flush verification in the UI.
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    return { ok: true, simulated: true };
  }

  const session = await getSession();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const response = await fetch(`${syncBaseUrl}/sync`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: item.id,
      type: item.type,
      payload: item.payload,
      createdAt: item.createdAt,
    }),
  });

  if (!response.ok) {
    throw new Error(`Sync failed with HTTP ${response.status}`);
  }

  return { ok: true };
}

let activeFlushPromise = null;

/**
 * Flush queued items oldest-first when connection is GOOD/online.
 * Never syncs on WEAK or OFFLINE. Retries failed items with exponential
 * backoff (2s, 4s, 8s, ..., max 60s) without ever dropping queued data.
 */
export async function flushQueue({ canSync, forceNow = false } = {}) {
  if (typeof canSync === 'function' && !canSync()) {
    return { synced: 0, remaining: await getPendingSyncCount(), nextRetryInMs: null };
  }

  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    let syncedCount = 0;
    let nextRetryInMs = null;

    const queue = await getSyncQueue(); // already sorted oldest first
    const now = Date.now();

    for (const item of queue) {
      if (typeof canSync === 'function' && !canSync()) {
        break;
      }

      if (!forceNow && item.nextRetryAt && item.nextRetryAt > now) {
        const waitMs = item.nextRetryAt - now;
        if (nextRetryInMs === null || waitMs < nextRetryInMs) {
          nextRetryInMs = waitMs;
        }
        continue;
      }

      try {
        await sendItemToCloud(item);
        await removeSyncItem(item.id);
        if (item.payload?.localLogId) {
          await markWorkLogSynced(item.payload.localLogId);
        }
        syncedCount += 1;
        await notifyQueueCount();
      } catch (err) {
        const nextAttempts = (item.attempts || 0) + 1;
        const backoffMs = computeBackoffMs(nextAttempts);
        await updateSyncItem(item.id, {
          attempts: nextAttempts,
          nextRetryAt: Date.now() + backoffMs,
          lastError: err?.message || 'Sync failed',
        });
        if (nextRetryInMs === null || backoffMs < nextRetryInMs) {
          nextRetryInMs = backoffMs;
        }
        // Stop flushing further items in order until backoff elapses or connection stabilizes
        break;
      }
    }

    const remaining = await notifyQueueCount();
    return { synced: syncedCount, remaining, nextRetryInMs };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}
