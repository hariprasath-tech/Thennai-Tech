import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';

const OVERRIDE_STORAGE_KEY = 'thennai_connection_mode_override';

export const GOOD_INTERVAL_MS = 15000;
export const WEAK_OR_OFFLINE_INTERVAL_MS = 5000;
export const PROBE_TIMEOUT_MS = 4000;
export const GOOD_LATENCY_THRESHOLD_MS = 800;
export const WEAK_LATENCY_THRESHOLD_MS = 3000;
export const HYSTERESIS_REQUIRED_SAMPLES = 3;
export const SAMPLE_WINDOW_SIZE = 3;

export function readManualOverride() {
  try {
    const saved = window.localStorage.getItem(OVERRIDE_STORAGE_KEY);
    if (saved === 'offline' || saved === 'online' || saved === 'auto') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function saveManualOverride(override) {
  const valid =
    override === 'offline' || override === 'online' || override === 'auto'
      ? override
      : 'auto';
  try {
    window.localStorage.setItem(OVERRIDE_STORAGE_KEY, valid);
  } catch {
    // Ignore storage errors
  }
  return valid;
}

export function getHealthUrl() {
  const configured = (import.meta.env.VITE_HEALTH_URL || '').trim();
  if (configured) return configured;

  // In web dev/preview (non-native), allow same-origin ping so DevTools
  // throttling / offline simulation works out of the box.
  if (!Capacitor.isNativePlatform() && typeof window !== 'undefined') {
    return `${window.location.origin}/?_health=1`;
  }

  const authBase = (import.meta.env.VITE_AUTH_API_URL || '').trim().replace(/\/+$/, '');
  if (authBase) return `${authBase}/health`;

  return '';
}

export function computeEffectiveMode(status, manualOverride) {
  if (manualOverride === 'offline') return 'offline';
  if (manualOverride === 'online') return 'online';
  return status === 'good' ? 'online' : 'offline';
}

/**
 * Classify link quality from device network status and the last <= 3 probe samples.
 */
export function classifySamples({ connected, connectionType, samples }) {
  const navigatorOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  if (!connected || connectionType === 'none' || navigatorOffline) {
    return 'offline';
  }

  if (!samples || samples.length === 0) {
    return 'offline';
  }

  const failedCount = samples.filter((s) => !s.ok).length;
  if (failedCount >= 2) {
    return 'offline';
  }

  const latest = samples[samples.length - 1];
  if (failedCount === 1) {
    return 'weak';
  }

  if (latest.latencyMs === null || latest.latencyMs === undefined) {
    return 'weak';
  }

  if (latest.latencyMs < GOOD_LATENCY_THRESHOLD_MS) {
    return 'good';
  }

  if (latest.latencyMs <= WEAK_LATENCY_THRESHOLD_MS) {
    return 'weak';
  }

  return 'weak';
}

async function probeHealthEndpoint(url) {
  if (!url) {
    // No external health URL configured on native build: rely on plugin status
    return { ok: true, latencyMs: null, skipped: true };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  const startedAt = performance.now();

  try {
    let response = await fetch(url, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });

    // Some static or gateway endpoints disallow HEAD; retry once with GET
    if (response.status === 405) {
      response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
    }

    const elapsedMs = Math.round(performance.now() - startedAt);
    // Any non-5xx HTTP response proves real round-trip reachability
    const ok = response.status < 500;
    return {
      ok,
      latencyMs: ok ? elapsedMs : null,
      timedOut: false,
      timestamp: Date.now(),
    };
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    return {
      ok: false,
      latencyMs: null,
      timedOut,
      timestamp: Date.now(),
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function createConnectivityMonitor() {
  const listeners = new Set();
  let networkHandle = null;
  let pollTimerId = null;
  let started = false;
  let paused = false;
  let checking = false;

  let pluginConnected =
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  let connectionType = pluginConnected ? 'unknown' : 'none';
  let samples = [];
  let hasInitialProbe = false;
  let status = pluginConnected ? 'good' : 'offline';
  let latencyMs = null;
  let manualOverride = readManualOverride();

  // Hysteresis state: require 3 consecutive classifications before switching
  let pendingCandidate = null;
  let pendingStreak = 0;

  function getSnapshot() {
    return {
      status,
      latencyMs,
      connectionType,
      mode: computeEffectiveMode(status, manualOverride),
      manualOverride,
    };
  }

  function emit() {
    const snapshot = getSnapshot();
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  function clearPollTimer() {
    if (pollTimerId !== null) {
      window.clearTimeout(pollTimerId);
      pollTimerId = null;
    }
  }

  function scheduleNextPoll() {
    clearPollTimer();
    if (!started || paused || manualOverride === 'offline') return;
    const delay =
      status === 'good' ? GOOD_INTERVAL_MS : WEAK_OR_OFFLINE_INTERVAL_MS;
    pollTimerId = window.setTimeout(() => {
      void runProbe();
    }, delay);
  }

  function applyImmediateOffline() {
    samples = [];
    latencyMs = null;
    pendingCandidate = null;
    pendingStreak = 0;
    if (status !== 'offline') {
      status = 'offline';
      emit();
    } else {
      emit();
    }
  }

  function applyClassifiedStatus(nextClassified) {
    if (!hasInitialProbe) {
      hasInitialProbe = true;
      status = nextClassified;
      pendingCandidate = null;
      pendingStreak = 0;
      emit();
      return;
    }

    if (nextClassified === status) {
      pendingCandidate = null;
      pendingStreak = 0;
      emit();
      return;
    }

    if (pendingCandidate === nextClassified) {
      pendingStreak += 1;
    } else {
      pendingCandidate = nextClassified;
      pendingStreak = 1;
    }

    if (pendingStreak >= HYSTERESIS_REQUIRED_SAMPLES) {
      status = nextClassified;
      pendingCandidate = null;
      pendingStreak = 0;
    }
    emit();
  }

  async function runProbe() {
    if (!started || paused || checking || manualOverride === 'offline') {
      return getSnapshot();
    }
    checking = true;

    try {
      const navigatorOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;

      if (!pluginConnected || connectionType === 'none' || navigatorOffline) {
        applyImmediateOffline();
        return getSnapshot();
      }

      const healthUrl = getHealthUrl();
      const sample = await probeHealthEndpoint(healthUrl);

      if (sample.skipped) {
        latencyMs = null;
        const nextStatus = pluginConnected ? 'good' : 'offline';
        if (nextStatus === 'offline') {
          applyImmediateOffline();
        } else {
          applyClassifiedStatus('good');
        }
        return getSnapshot();
      }

      samples = [...samples, sample].slice(-SAMPLE_WINDOW_SIZE);
      latencyMs = sample.ok ? sample.latencyMs : latencyMs;

      const classified = classifySamples({
        connected: pluginConnected,
        connectionType,
        samples,
      });

      applyClassifiedStatus(classified);
      return getSnapshot();
    } finally {
      checking = false;
      scheduleNextPoll();
    }
  }

  function handlePluginStatus(netStatus) {
    pluginConnected = Boolean(netStatus?.connected);
    connectionType = netStatus?.connectionType || (pluginConnected ? 'unknown' : 'none');

    if (!pluginConnected || connectionType === 'none') {
      applyImmediateOffline();
      scheduleNextPoll();
      return;
    }

    // Network just returned: reset failure window and check right away
    emit();
    void runProbe();
  }

  function handleBrowserOnline() {
    pluginConnected = true;
    if (connectionType === 'none') connectionType = 'unknown';
    void runProbe();
  }

  function handleBrowserOffline() {
    pluginConnected = false;
    connectionType = 'none';
    applyImmediateOffline();
    scheduleNextPoll();
  }

  async function start() {
    if (started) return;
    started = true;
    paused = typeof document !== 'undefined' ? document.hidden : false;

    try {
      const initial = await Network.getStatus();
      pluginConnected = Boolean(initial?.connected);
      connectionType = initial?.connectionType || (pluginConnected ? 'unknown' : 'none');
    } catch {
      pluginConnected = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      connectionType = pluginConnected ? 'unknown' : 'none';
    }

    try {
      networkHandle = await Network.addListener(
        'networkStatusChange',
        handlePluginStatus
      );
    } catch {
      networkHandle = null;
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleBrowserOnline);
      window.addEventListener('offline', handleBrowserOffline);
    }

    if (!pluginConnected || connectionType === 'none') {
      applyImmediateOffline();
    }

    if (!paused) {
      await runProbe();
    }
  }

  function pause() {
    paused = true;
    clearPollTimer();
  }

  function resume() {
    if (!started) return;
    paused = false;
    void runProbe();
  }

  function stop() {
    started = false;
    paused = false;
    clearPollTimer();

    if (networkHandle && typeof networkHandle.remove === 'function') {
      void networkHandle.remove();
      networkHandle = null;
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleBrowserOnline);
      window.removeEventListener('offline', handleBrowserOffline);
    }
  }

  function setManualOverride(nextOverride) {
    manualOverride = saveManualOverride(nextOverride);
    if (manualOverride === 'offline') {
      clearPollTimer();
      emit();
    } else {
      emit();
      if (started && !paused) {
        void runProbe();
      }
    }
    return getSnapshot();
  }

  function subscribe(listener) {
    listeners.add(listener);
    listener(getSnapshot());
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    start,
    stop,
    pause,
    resume,
    checkNow: runProbe,
    setManualOverride,
    getSnapshot,
    subscribe,
  };
}
