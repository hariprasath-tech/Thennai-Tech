import { useCallback, useEffect, useRef, useState } from 'react';
import { BLE_TIMINGS } from '../services/bleConstants.js';

/**
 * Cutter ON/OFF toggle requiring a deliberate 1-second hold to switch ON,
 * while switching OFF immediately with a single tap.
 */
export default function CutterControl({
  cutterOn,
  powerPct,
  onPowerChange,
  onTurnOn,
  onTurnOff,
  disabled = false,
  disabledReason = '',
  testMode = false,
}) {
  const [holdProgress, setHoldProgress] = useState(0); // 0..100
  const [isHolding, setIsHolding] = useState(false);

  const holdStartRef = useRef(0);
  const rafRef = useRef(null);
  const activePointerRef = useRef(null);

  const cancelHold = useCallback(() => {
    activePointerRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (disabled || cutterOn) {
      cancelHold();
    }
  }, [disabled, cutterOn, cancelHold]);

  useEffect(() => () => cancelHold(), [cancelHold]);

  const startHoldToTurnOn = (event) => {
    if (disabled || cutterOn || activePointerRef.current !== null) return;
    event.preventDefault();
    activePointerRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    holdStartRef.current = performance.now();
    setIsHolding(true);
    setHoldProgress(0);

    const step = (now) => {
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(100, (elapsed / BLE_TIMINGS.CUTTER_HOLD_CONFIRM_MS) * 100);
      setHoldProgress(pct);

      if (pct >= 100) {
        cancelHold();
        if (typeof onTurnOn === 'function') {
          onTurnOn();
        }
        return;
      }

      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleRelease = (event) => {
    if (activePointerRef.current !== event.pointerId) return;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    cancelHold();
  };

  const handleInstantOff = () => {
    cancelHold();
    if (typeof onTurnOff === 'function') {
      onTurnOff();
    }
  };

  return (
    <div className="cutter-panel">
      <div className="drive-panel-header">
        <span className="drive-panel-label">
          Cutter {testMode ? '(Test)' : ''}
        </span>
        <span
          className={`cutter-state-pill ${
            cutterOn ? 'cutter-state-pill--on' : 'cutter-state-pill--off'
          }`}
        >
          {cutterOn ? 'ACTIVE' : 'OFF'}
        </span>
      </div>

      {cutterOn ? (
        <button
          type="button"
          className="cutter-btn cutter-btn--on"
          onClick={handleInstantOff}
          aria-label="Turn cutter OFF immediately"
        >
          <svg
            className="cutter-btn__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
          </svg>
          <span>Tap to Turn Cutter OFF</span>
        </button>
      ) : (
        <button
          type="button"
          className={`cutter-btn cutter-btn--off ${
            isHolding ? 'cutter-btn--holding' : ''
          }`}
          disabled={disabled}
          onPointerDown={startHoldToTurnOn}
          onPointerUp={handleRelease}
          onPointerCancel={handleRelease}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (!disabled && typeof onTurnOn === 'function') {
                onTurnOn();
              }
            }
          }}
          aria-label="Hold for 1 second to turn cutter ON"
        >
          <span
            className="cutter-btn__fill"
            style={{ transform: `scaleX(${holdProgress / 100})` }}
            aria-hidden="true"
          />
          <svg
            className="cutter-btn__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v10M7 12h10" />
          </svg>
          <span className="cutter-btn__text">
            {disabled
              ? disabledReason || 'Cutter Locked'
              : isHolding
              ? 'Keep Holding…'
              : 'Hold 1s: Cutter ON'}
          </span>
        </button>
      )}

      <div className="cutter-power">
        <div className="cutter-power__header">
          <label htmlFor="cutter-power-range" className="cutter-power__label">
            Blade Power
          </label>
          <span className="cutter-power__value">{powerPct}%</span>
        </div>
        <input
          id="cutter-power-range"
          type="range"
          min={20}
          max={100}
          step={10}
          value={powerPct}
          disabled={disabled}
          onChange={(e) => onPowerChange(Number(e.target.value))}
          className="cutter-power__slider"
        />
      </div>
    </div>
  );
}
