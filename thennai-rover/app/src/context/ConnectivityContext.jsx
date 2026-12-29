import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createConnectivityMonitor } from '../services/connectivity.js';
import { getPendingSyncCount } from '../services/database.js';
import { flushQueue, queueAction, subscribeQueueCount } from '../services/sync.js';

const ConnectivityContext = createContext(null);

export function ConnectivityProvider({ children }) {
  const monitorRef = useRef(null);
  if (!monitorRef.current) {
    monitorRef.current = createConnectivityMonitor();
  }

  const [state, setState] = useState(() => monitorRef.current.getSnapshot());
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [connToast, setConnToast] = useState(null);

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const prevModeRef = useRef(null);
  const retryTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const isMountedRef = useRef(true);

  const showConnToast = useCallback((type, message) => {
    if (!isMountedRef.current) return;
    setConnToast({ type, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setConnToast(null);
      }
    }, 4500);
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const canSyncNow = useCallback(() => {
    const snap = monitorRef.current?.getSnapshot() || latestStateRef.current;
    // Never auto-sync on WEAK or OFFLINE; require online mode (status GOOD in auto)
    if (snap.manualOverride === 'offline') return false;
    if (snap.manualOverride === 'online') return snap.mode === 'online';
    return snap.status === 'good' && snap.mode === 'online';
  }, []);

  const runSync = useCallback(
    async ({ forceNow = false } = {}) => {
      if (!canSyncNow()) {
        return { synced: 0, remaining: pendingSyncCount, nextRetryInMs: null };
      }

      clearRetryTimer();
      setIsSyncing(true);
      try {
        const result = await flushQueue({ canSync: canSyncNow, forceNow });
        if (
          isMountedRef.current &&
          result.nextRetryInMs !== null &&
          result.remaining > 0 &&
          canSyncNow()
        ) {
          retryTimerRef.current = window.setTimeout(() => {
            void runSync();
          }, result.nextRetryInMs);
        }
        return result;
      } finally {
        if (isMountedRef.current) {
          setIsSyncing(false);
        }
      }
    },
    [canSyncNow, clearRetryTimer, pendingSyncCount]
  );

  // Start connectivity monitor + pause/resume on visibilitychange + cleanup
  useEffect(() => {
    isMountedRef.current = true;
    const monitor = monitorRef.current;

    const unsubscribeMonitor = monitor.subscribe((snapshot) => {
      if (!isMountedRef.current) return;
      setState(snapshot);
    });

    const unsubscribeQueue = subscribeQueueCount((count) => {
      if (!isMountedRef.current) return;
      setPendingSyncCount(count);
    });

    const handleVisibilityChange = () => {
      if (document.hidden) {
        monitor.pause();
        clearRetryTimer();
      } else {
        monitor.resume();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void monitor.start();

    return () => {
      isMountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeMonitor();
      unsubscribeQueue();
      clearRetryTimer();
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      monitor.stop();
    };
  }, [clearRetryTimer]);

  // Mode transition toasts + automatic queue flush when returning to GOOD/online
  useEffect(() => {
    const previousMode = prevModeRef.current;
    prevModeRef.current = state.mode;

    if (previousMode === null) {
      // On initial boot, if already online and queue has items, flush quietly
      if (state.mode === 'online' && state.status === 'good') {
        void getPendingSyncCount().then((count) => {
          if (count > 0 && isMountedRef.current) {
            void runSync();
          }
        });
      }
      return;
    }

    if (previousMode === state.mode) return;

    if (state.mode === 'online') {
      void getPendingSyncCount().then((count) => {
        if (!isMountedRef.current) return;
        if (count > 0) {
          const label = count === 1 ? '1 item' : `${count} items`;
          showConnToast('online', `Back online. Syncing ${label}...`);
          void runSync();
        } else {
          showConnToast('online', 'Back online.');
        }
      });
    } else {
      clearRetryTimer();
      showConnToast('offline', 'You are offline. Data is saved on the phone.');
    }
  }, [state.mode, state.status, clearRetryTimer, runSync, showConnToast]);

  const setManualOverride = useCallback((choice) => {
    const snapshot = monitorRef.current.setManualOverride(choice);
    setState(snapshot);
    return snapshot;
  }, []);

  const refreshNow = useCallback(() => monitorRef.current.checkNow(), []);

  const enqueueSync = useCallback(
    async (type, payload) => {
      const item = await queueAction(type, payload);
      if (canSyncNow()) {
        void runSync();
      }
      return item;
    },
    [canSyncNow, runSync]
  );

  const value = useMemo(
    () => ({
      status: state.status,
      latencyMs: state.latencyMs,
      connectionType: state.connectionType,
      mode: state.mode,
      manualOverride: state.manualOverride,
      isOnlineMode: state.mode === 'online',
      pendingSyncCount,
      isSyncing,
      setManualOverride,
      refreshNow,
      enqueueSync,
      syncNow: () => runSync({ forceNow: true }),
    }),
    [
      state.status,
      state.latencyMs,
      state.connectionType,
      state.mode,
      state.manualOverride,
      pendingSyncCount,
      isSyncing,
      setManualOverride,
      refreshNow,
      enqueueSync,
      runSync,
    ]
  );

  return (
    <ConnectivityContext.Provider value={value}>
      {children}
      {connToast ? (
        <div
          className={`conn-toast conn-toast--${connToast.type}`}
          role="status"
          aria-live="polite"
        >
          <span className="conn-toast__dot" aria-hidden="true" />
          <span className="conn-toast__text">{connToast.message}</span>
          <button
            type="button"
            className="conn-toast__close"
            onClick={() => setConnToast(null)}
            aria-label="Dismiss connection notice"
          >
            ×
          </button>
        </div>
      ) : null}
    </ConnectivityContext.Provider>
  );
}

export function useConnectivity() {
  const ctx = useContext(ConnectivityContext);
  if (!ctx) {
    throw new Error('useConnectivity must be used inside a ConnectivityProvider');
  }
  return ctx;
}
