import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { KeepAwake } from '@capacitor-community/keep-awake';
import farmBgUrl from '../assets/coconut-farm-bg.webp';
import ConnectionBadge from '../components/ConnectionBadge.jsx';
import CutterControl from '../components/CutterControl.jsx';
import Joystick from '../components/Joystick.jsx';
import StatusCard from '../components/StatusCard.jsx';
import StopButton from '../components/StopButton.jsx';
import VideoStream from '../components/VideoStream.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import { BLE_EVENTS, BLE_TIMINGS } from '../services/bleConstants.js';
import bluetoothService from '../services/bluetooth.js';
import { saveRoverEvent, saveWorkLog } from '../services/database.js';
import '../styles/drive.css';

const HINT_SEEN_KEY = 'thennai_drive_hint_seen';

function formatTimer(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

async function triggerHaptic(kind) {
  try {
    if (kind === 'stop') {
      await Haptics.impact({ style: ImpactStyle.Heavy });
      return;
    }
    if (kind === 'cutter') {
      await Haptics.impact({ style: ImpactStyle.Medium });
      return;
    }
    if (kind === 'error') {
      await Haptics.notification({ type: NotificationType.Error });
      return;
    }
    await Haptics.notification({ type: NotificationType.Warning });
  } catch {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'error' || kind === 'stop' ? [120, 60, 120] : 60);
    }
  }
}

export default function Drive() {
  const navigate = useNavigate();
  const { enqueueSync } = useConnectivity();

  const [bleState, setBleState] = useState(() => bluetoothService.getSnapshot());
  const [joystickVec, setJoystickVec] = useState({ x: 0, y: 0, magnitude: 0 });
  const [cutterOn, setCutterOn] = useState(false);
  const [cutterPower, setCutterPower] = useState(80);
  const [batteryPct, setBatteryPct] = useState(84);
  const [stopped, setStopped] = useState(false);
  const [stoppedReason, setStoppedReason] = useState('');

  // Safety interlock states
  const [overloadLocked, setOverloadLocked] = useState(false);
  const [overloadSecondsLeft, setOverloadSecondsLeft] = useState(0);
  const [obstacleWarning, setObstacleWarning] = useState(false);
  const [batteryWarning, setBatteryWarning] = useState('');
  const [testMode, setTestMode] = useState(false);

  // Work-hour session timer
  const [workStartedAt, setWorkStartedAt] = useState(null);
  const [workElapsedSec, setWorkElapsedSec] = useState(0);

  // First-time hint overlay
  const [showHint, setShowHint] = useState(() => {
    try {
      return window.localStorage.getItem(HINT_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const workStartedAtRef = useRef(null);
  workStartedAtRef.current = workStartedAt;
  const batteryWarned20Ref = useRef(false);
  const batteryStopped10Ref = useRef(false);
  const logEventRef = useRef(null);
  const endWorkSessionRef = useRef(null);

  const logEvent = useCallback(
    async (action, details = {}) => {
      try {
        const saved = await saveRoverEvent({
          action,
          batteryPct,
          cutterOn,
          testMode,
          ...details,
        });
        await enqueueSync('rover_event', {
          action,
          batteryPct,
          cutterOn,
          testMode,
          ...details,
          at: saved.createdAt,
        });
      } catch {
        // Never block rover safety flow if storage fails
      }
    },
    [batteryPct, cutterOn, testMode, enqueueSync]
  );

  logEventRef.current = logEvent;

  const ensureWorkSessionStarted = useCallback(() => {
    if (workStartedAtRef.current) return;
    const now = Date.now();
    workStartedAtRef.current = now;
    setWorkStartedAt(now);
    setWorkElapsedSec(0);
    void logEvent('WORK_HOUR_START', { startedAt: now });
  }, [logEvent]);

  const endWorkSession = useCallback(
    async (reason = 'completed') => {
      const started = workStartedAtRef.current;
      if (!started) return;
      workStartedAtRef.current = null;
      setWorkStartedAt(null);
      const ended = Date.now();
      const durationSec = Math.max(1, Math.round((ended - started) / 1000));
      const hours = Number((durationSec / 3600).toFixed(3));
      try {
        const savedLog = await saveWorkLog({
          hours,
          durationSec,
          notes: `Rover session (${reason})`,
          batteryPct,
        });
        await enqueueSync('work_log', {
          localLogId: savedLog.id,
          hours,
          durationSec,
          reason,
          startedAt: started,
          endedAt: ended,
        });
        await logEvent('WORK_HOUR_END', { startedAt: started, endedAt: ended, durationSec });
      } catch {
        // Safe fallback
      }
    },
    [batteryPct, enqueueSync, logEvent]
  );

  endWorkSessionRef.current = endWorkSession;

  const executeEmergencyStop = useCallback(
    (reasonLabel = 'Manual Emergency Stop', showRedOverlay = true) => {
      setJoystickVec({ x: 0, y: 0, magnitude: 0 });
      setCutterOn(false);
      void bluetoothService.sendCutter(false);
      void bluetoothService.sendStop();
      if (showRedOverlay) {
        setStopped(true);
        setStoppedReason(reasonLabel);
      }
      void triggerHaptic('stop');
      void logEvent('STOP', { reason: reasonLabel });
      void endWorkSession(reasonLabel);
    },
    [endWorkSession, logEvent]
  );

  // Lock landscape, keep awake, hide system bars on enter; unlock & STOP on leave
  useEffect(() => {
    const enterControllerMode = async () => {
      try {
        await ScreenOrientation.lock({ orientation: 'landscape' });
      } catch {
        // Desktop browsers may disallow orientation lock
      }
      try {
        await KeepAwake.keepAwake();
      } catch {
        // Ignore on unsupported web environments
      }
      if (Capacitor.isNativePlatform()) {
        try {
          await StatusBar.hide();
        } catch {
          // Ignore status bar errors
        }
      } else if (document.documentElement?.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    };

    void enterControllerMode();

    return () => {
      void bluetoothService.sendCutter(false);
      void bluetoothService.sendStop();
      void endWorkSessionRef.current?.('left_controller');

      ScreenOrientation.unlock().catch(() => {});
      KeepAwake.allowSleep().catch(() => {});
      if (Capacitor.isNativePlatform()) {
        StatusBar.show().catch(() => {});
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Subscribe to BLE connection status, disconnect, and incoming firmware safety events
  useEffect(() => {
    const unsubStatus = bluetoothService.subscribeStatus((snap) => {
      setBleState(snap);
      if (!snap.connected) {
        setCutterOn(false);
      }
    });

    const unsubDisconnect = bluetoothService.subscribeDisconnect((reason) => {
      setJoystickVec({ x: 0, y: 0, magnitude: 0 });
      setCutterOn(false);
      void triggerHaptic('warning');
      void logEventRef.current?.('BLE_DISCONNECT_AUTO_STOP', { reason });
      void endWorkSessionRef.current?.('ble_disconnected');
    });

    const unsubEvents = bluetoothService.subscribeEvents((ev) => {
      if (ev.type === BLE_EVENTS.OVERLOAD) {
        setJoystickVec({ x: 0, y: 0, magnitude: 0 });
        setCutterOn(false);
        void bluetoothService.sendCutter(false);
        void bluetoothService.sendStop();
        setOverloadLocked(true);
        setOverloadSecondsLeft(Math.ceil(BLE_TIMINGS.OVERLOAD_LOCKOUT_MS / 1000));
        void triggerHaptic('error');
        void logEventRef.current?.('MOTOR_OVERLOAD');
        return;
      }

      if (ev.type === BLE_EVENTS.OBSTACLE) {
        setJoystickVec({ x: 0, y: 0, magnitude: 0 });
        setCutterOn(false);
        void bluetoothService.sendCutter(false);
        void bluetoothService.sendStop();
        setObstacleWarning(true);
        void triggerHaptic('warning');
        void logEventRef.current?.('OBSTACLE_DETECTED');
        return;
      }

      if (ev.type === BLE_EVENTS.BATTERY) {
        const pct = ev.value;
        setBatteryPct(pct);

        if (pct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT) {
          setCutterOn(false);
          void bluetoothService.sendCutter(false);
          setBatteryWarning(`Critical battery (${pct}%). Cutter stopped automatically.`);
          if (!batteryStopped10Ref.current) {
            batteryStopped10Ref.current = true;
            void triggerHaptic('error');
            void logEventRef.current?.('LOW_BATTERY_CUTTER_STOP', { batteryPct: pct });
          }
        } else if (pct <= BLE_TIMINGS.LOW_BATTERY_WARN_PCT) {
          batteryStopped10Ref.current = false;
          setBatteryWarning(`Low battery (${pct}%). Please return rover for charging.`);
          if (!batteryWarned20Ref.current) {
            batteryWarned20Ref.current = true;
            void triggerHaptic('warning');
            void logEventRef.current?.('LOW_BATTERY_WARN', { batteryPct: pct });
          }
        } else {
          batteryWarned20Ref.current = false;
          batteryStopped10Ref.current = false;
          setBatteryWarning('');
        }
      }
    });

    if (import.meta.env.DEV) {
      window.__thennaiBleDebug = bluetoothService;
    }

    return () => {
      unsubStatus();
      unsubDisconnect();
      unsubEvents();
      if (import.meta.env.DEV) {
        delete window.__thennaiBleDebug;
      }
    };
  }, []);

  // Send STOP when app goes to background, screen locks, page hides, or error occurs
  useEffect(() => {
    const handleBackgroundOrLock = () => {
      if (document.hidden) {
        setJoystickVec({ x: 0, y: 0, magnitude: 0 });
        setCutterOn(false);
        void bluetoothService.sendCutter(false);
        void bluetoothService.sendStop();
        void logEventRef.current?.('BACKGROUND_AUTO_STOP');
        void endWorkSessionRef.current?.('app_backgrounded');
      }
    };

    const handlePageHide = () => {
      void bluetoothService.sendCutter(false);
      void bluetoothService.sendStop();
    };

    const handleWindowError = () => {
      void bluetoothService.sendCutter(false);
      void bluetoothService.sendStop();
    };

    document.addEventListener('visibilitychange', handleBackgroundOrLock);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('error', handleWindowError);

    return () => {
      document.removeEventListener('visibilitychange', handleBackgroundOrLock);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('error', handleWindowError);
    };
  }, []);

  // 100 ms heartbeat while joystick or cutter command is active
  const isDrivingActive = joystickVec.x !== 0 || joystickVec.y !== 0;
  const controlsLocked = stopped || overloadLocked || obstacleWarning;

  useEffect(() => {
    if ((!isDrivingActive && !cutterOn) || controlsLocked || !bleState.connected) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      void bluetoothService.sendHeartbeat();
    }, BLE_TIMINGS.HEARTBEAT_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isDrivingActive, cutterOn, controlsLocked, bleState.connected]);

  // 3-second motor overload lockout countdown
  useEffect(() => {
    if (!overloadLocked || overloadSecondsLeft <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setOverloadSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [overloadLocked, overloadSecondsLeft]);

  // Work-hour timer tick
  useEffect(() => {
    if (!workStartedAt) return undefined;
    const timer = window.setInterval(() => {
      setWorkElapsedSec(Math.floor((Date.now() - workStartedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [workStartedAt]);

  const handleJoystickChange = useCallback(
    (vec) => {
      if (controlsLocked) return;
      setJoystickVec(vec);
      if (vec.x !== 0 || vec.y !== 0) {
        ensureWorkSessionStarted();
      }
      if (bleState.connected) {
        void bluetoothService.sendDrive(vec.x, vec.y);
      }
    },
    [controlsLocked, bleState.connected, ensureWorkSessionStarted]
  );

  const handleCutterTurnOn = () => {
    if (
      controlsLocked ||
      !bleState.connected ||
      batteryPct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT
    ) {
      return;
    }
    ensureWorkSessionStarted();
    setCutterOn(true);
    void bluetoothService.sendCutter(true, cutterPower);
    void triggerHaptic('cutter');
    void logEvent('CUTTER_ON', { powerPct: cutterPower });
  };

  const handleCutterTurnOff = () => {
    setCutterOn(false);
    void bluetoothService.sendCutter(false);
    void triggerHaptic('cutter');
    void logEvent('CUTTER_OFF');
  };

  const handlePowerChange = (nextPower) => {
    setCutterPower(nextPower);
    if (cutterOn && bleState.connected) {
      void bluetoothService.sendCutter(true, nextPower);
    }
  };

  const handleResumeAfterSafety = () => {
    if (overloadLocked && overloadSecondsLeft > 0) return;
    setOverloadLocked(false);
    setObstacleWarning(false);
    void logEvent('SAFETY_RESUMED');
  };

  const handleResetStopped = () => {
    setStopped(false);
    setStoppedReason('');
    void logEvent('STOP_RESET');
  };

  const handleToggleTestMode = () => {
    const next = !testMode;
    setTestMode(next);
    void logEvent(next ? 'TEST_MODE_BLADE_REMOVED_ON' : 'TEST_MODE_BLADE_REMOVED_OFF');
  };

  const dismissHint = () => {
    setShowHint(false);
    try {
      window.localStorage.setItem(HINT_SEEN_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const cutterDisabled =
    controlsLocked ||
    !bleState.connected ||
    batteryPct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT;

  let cutterDisabledReason = '';
  if (stopped) cutterDisabledReason = 'Stopped — Tap Reset';
  else if (!bleState.connected) cutterDisabledReason = 'Connect BLE First';
  else if (overloadLocked) cutterDisabledReason = 'Overload Locked';
  else if (obstacleWarning) cutterDisabledReason = 'Obstacle Stopped';
  else if (batteryPct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT) {
    cutterDisabledReason = 'Low Battery (<10%)';
  }

  const batteryTone =
    batteryPct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT
      ? 'danger'
      : batteryPct <= BLE_TIMINGS.LOW_BATTERY_WARN_PCT
      ? 'warn'
      : 'good';

  return (
    <div className="drive-page">
      <div className="drive-bg-layer" aria-hidden="true">
        <img className="drive-bg-img" src={farmBgUrl} alt="" />
        <div className="drive-bg-overlay" />
      </div>

      <div className="drive-shell">
        <header className="drive-topbar">
          <div className="drive-topbar__left">
            <button
              type="button"
              className="drive-back-btn"
              onClick={() => navigate('/home')}
            >
              ← Back
            </button>

            <StatusCard
              label="Battery"
              value={`${batteryPct}%`}
              tone={batteryTone}
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="2" y="7" width="18" height="10" rx="2" />
                  <path d="M22 10v4" />
                  <rect x="5" y="10" width="9" height="4" fill="currentColor" stroke="none" />
                </svg>
              }
            />

            <StatusCard
              label="Bluetooth"
              value={
                bleState.connected
                  ? bleState.deviceName || 'Connected'
                  : bleState.status === 'connecting'
                  ? 'Connecting…'
                  : 'Disconnected'
              }
              tone={bleState.connected ? 'good' : bleState.status === 'error' ? 'danger' : 'warn'}
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M6.5 6.5l11 11L12 22V2l5.5 4.5-11 11" />
                </svg>
              }
              action={
                !bleState.connected ? (
                  <button
                    type="button"
                    className="drive-ble-btn"
                    onClick={() => void bluetoothService.reconnect()}
                  >
                    Reconnect
                  </button>
                ) : null
              }
            />
          </div>

          <div className="drive-topbar__right">
            <ConnectionBadge />

            <StatusCard
              label="Work Time"
              value={formatTimer(workElapsedSec)}
              tone="neutral"
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              }
            />

            <button
              type="button"
              className={`drive-test-btn ${testMode ? 'drive-test-btn--active' : ''}`}
              aria-pressed={testMode}
              onClick={handleToggleTestMode}
            >
              {testMode ? 'Test Mode: ON' : 'Test Mode (Blade Removed)'}
            </button>
          </div>
        </header>

        {/* Safety, BLE error, and Test Mode banners */}
        <div className="drive-banners">
          {testMode ? (
            <div className="drive-banner drive-banner--test" role="status">
              <span>TEST MODE (Blade removed) — Verify area is clear before testing.</span>
            </div>
          ) : null}

          {bleState.error && !bleState.connected ? (
            <div className="drive-banner drive-banner--warn" role="alert">
              <span>Bluetooth: {bleState.error}</span>
              <button
                type="button"
                className="drive-banner__btn"
                onClick={() => void bluetoothService.reconnect()}
              >
                Reconnect
              </button>
            </div>
          ) : null}

          {batteryWarning ? (
            <div
              className={`drive-banner ${
                batteryPct <= BLE_TIMINGS.LOW_BATTERY_CUTTER_STOP_PCT
                  ? 'drive-banner--danger'
                  : 'drive-banner--warn'
              }`}
              role="alert"
            >
              <span>{batteryWarning}</span>
            </div>
          ) : null}

          {overloadLocked ? (
            <div className="drive-banner drive-banner--danger" role="alert">
              <span>Motor overload. Stopped automatically</span>
              <button
                type="button"
                className="drive-banner__btn"
                disabled={overloadSecondsLeft > 0}
                onClick={handleResumeAfterSafety}
              >
                {overloadSecondsLeft > 0
                  ? `Clear obstruction (${overloadSecondsLeft}s)`
                  : 'Clear & Resume'}
              </button>
            </div>
          ) : null}

          {obstacleWarning ? (
            <div className="drive-banner drive-banner--danger" role="alert">
              <span>Obstacle detected. Rover stopped for safety.</span>
              <button
                type="button"
                className="drive-banner__btn"
                onClick={handleResumeAfterSafety}
              >
                Resume
              </button>
            </div>
          ) : null}
        </div>

        {/* 3-Column Landscape Controller */}
        <main className="drive-grid">
          <section className="drive-panel" aria-label="Left drive joystick">
            <Joystick disabled={controlsLocked} onChange={handleJoystickChange} />
          </section>

          <section className="drive-panel" aria-label="Center live camera">
            <VideoStream />
          </section>

          <section className="drive-panel drive-right-col" aria-label="Right cutter and stop">
            <CutterControl
              cutterOn={cutterOn}
              powerPct={cutterPower}
              onPowerChange={handlePowerChange}
              onTurnOn={handleCutterTurnOn}
              onTurnOff={handleCutterTurnOff}
              disabled={cutterDisabled}
              disabledReason={cutterDisabledReason}
              testMode={testMode}
            />

            <div className="stop-dock">
              <StopButton
                onStop={() => executeEmergencyStop('Emergency Stop button pressed', true)}
              />
            </div>
          </section>
        </main>
      </div>

      {/* Full-screen red STOPPED overlay requiring deliberate Reset */}
      {stopped ? (
        <div
          className="stopped-overlay"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="stopped-heading"
        >
          <h1 id="stopped-heading" className="stopped-overlay__title">
            STOPPED
          </h1>
          <p className="stopped-overlay__desc">
            {stoppedReason || 'Motors and cutter have been stopped.'} Check that the rover
            area is safe before resetting.
          </p>
          <button
            type="button"
            className="stopped-overlay__reset"
            onClick={handleResetStopped}
          >
            Reset to Drive
          </button>
        </div>
      ) : null}

      {/* First-time hint overlay */}
      {showHint ? (
        <div
          className="drive-hint-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-hint-title"
        >
          <div className="drive-hint-card">
            <h2 id="drive-hint-title" className="drive-hint-card__title">
              Controller Guide
            </h2>
            <p className="drive-hint-card__text">
              Left: drive. Right: cutter. Red: STOP.
            </p>
            <button type="button" className="drive-hint-card__btn" onClick={dismissHint}>
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
