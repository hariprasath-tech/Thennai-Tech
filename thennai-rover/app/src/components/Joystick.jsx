import { useCallback, useEffect, useRef, useState } from 'react';
import { BLE_TIMINGS } from '../services/bleConstants.js';

/**
 * Multi-touch proportional 2D joystick with dead-zone and dead-man release.
 * Uses pointerId capture so the farmer can steer with the left thumb while
 * tapping EMERGENCY STOP with the right thumb simultaneously.
 */
export default function Joystick({
  disabled = false,
  deadZone = BLE_TIMINGS.JOYSTICK_DEAD_ZONE,
  sendIntervalMs = BLE_TIMINGS.JOYSTICK_SEND_INTERVAL_MS,
  onChange,
}) {
  const padRef = useRef(null);
  const activePointerRef = useRef(null);
  const lastSentAtRef = useRef(0);
  const lastSentVecRef = useRef({ x: 0, y: 0 });
  const throttleTimerRef = useRef(null);
  const latestVecRef = useRef({ x: 0, y: 0, magnitude: 0 });

  const [knobOffset, setKnobOffset] = useState({ px: 0, py: 0 });
  const [readout, setReadout] = useState({ x: 0, y: 0, magnitude: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const emitImmediate = useCallback(
    (vec) => {
      lastSentAtRef.current = performance.now();
      lastSentVecRef.current = { x: vec.x, y: vec.y };
      if (typeof onChange === 'function') {
        onChange(vec);
      }
    },
    [onChange]
  );

  const scheduleRateLimitedEmit = useCallback(
    (vec) => {
      latestVecRef.current = vec;
      const now = performance.now();
      const elapsed = now - lastSentAtRef.current;

      if (elapsed >= sendIntervalMs) {
        if (throttleTimerRef.current) {
          window.clearTimeout(throttleTimerRef.current);
          throttleTimerRef.current = null;
        }
        emitImmediate(vec);
        return;
      }

      if (!throttleTimerRef.current) {
        throttleTimerRef.current = window.setTimeout(() => {
          throttleTimerRef.current = null;
          emitImmediate(latestVecRef.current);
        }, Math.max(0, sendIntervalMs - elapsed));
      }
    },
    [emitImmediate, sendIntervalMs]
  );

  const resetToZero = useCallback(() => {
    activePointerRef.current = null;
    setIsDragging(false);
    setKnobOffset({ px: 0, py: 0 });
    const zero = { x: 0, y: 0, magnitude: 0 };
    latestVecRef.current = zero;
    setReadout(zero);
    if (throttleTimerRef.current) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    if (lastSentVecRef.current.x !== 0 || lastSentVecRef.current.y !== 0) {
      emitImmediate(zero);
    }
  }, [emitImmediate]);

  // Dead-man release if disabled or window loses focus
  useEffect(() => {
    if (disabled) {
      resetToZero();
    }
  }, [disabled, resetToZero]);

  useEffect(() => {
    const handleBlur = () => resetToZero();
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('blur', handleBlur);
      if (throttleTimerRef.current) {
        window.clearTimeout(throttleTimerRef.current);
      }
    };
  }, [resetToZero]);

  const updateFromPointer = (clientX, clientY) => {
    const pad = padRef.current;
    if (!pad) return;

    const rect = pad.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxRadius = Math.max(24, rect.width * 0.34);

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);
    const clampedDist = Math.min(distance, maxRadius);
    const angle = Math.atan2(dy, dx);

    const px = Math.cos(angle) * clampedDist;
    const py = Math.sin(angle) * clampedDist;
    setKnobOffset({ px, py });

    const normMag = clampedDist / maxRadius;
    if (normMag < deadZone) {
      const zero = { x: 0, y: 0, magnitude: 0 };
      setReadout(zero);
      scheduleRateLimitedEmit(zero);
      return;
    }

    const scaledMag = (normMag - deadZone) / (1 - deadZone);
    const x = Number((Math.cos(angle) * scaledMag).toFixed(2));
    // Screen Y is down, so invert for forward = +1, reverse = -1
    const y = Number((-Math.sin(angle) * scaledMag).toFixed(2));
    const vec = {
      x: Math.max(-1, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
      magnitude: Math.min(1, Math.round(scaledMag * 100) / 100),
    };
    setReadout(vec);
    scheduleRateLimitedEmit(vec);
  };

  const handlePointerDown = (event) => {
    if (disabled || activePointerRef.current !== null) return;
    event.preventDefault();
    activePointerRef.current = event.pointerId;
    setIsDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore capture errors
    }
    updateFromPointer(event.clientX, event.clientY);
  };

  const handlePointerMove = (event) => {
    if (disabled || activePointerRef.current !== event.pointerId) return;
    event.preventDefault();
    updateFromPointer(event.clientX, event.clientY);
  };

  const handlePointerRelease = (event) => {
    if (activePointerRef.current !== event.pointerId) return;
    event.preventDefault();
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    resetToZero();
  };

  const speedPct = Math.round(readout.magnitude * 100);

  return (
    <div className="drive-joystick-wrap">
      <div className="drive-panel-header">
        <span className="drive-panel-label">Drive</span>
        <span className="drive-panel-value">{speedPct}%</span>
      </div>

      <div
        ref={padRef}
        role="application"
        aria-label="Rover drive joystick"
        aria-disabled={disabled}
        className={`joystick-pad ${disabled ? 'joystick-pad--disabled' : ''} ${
          isDragging ? 'joystick-pad--active' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
      >
        <span className="joystick-dir joystick-dir--top" aria-hidden="true">
          FWD
        </span>
        <span className="joystick-dir joystick-dir--bottom" aria-hidden="true">
          REV
        </span>
        <span className="joystick-dir joystick-dir--left" aria-hidden="true">
          L
        </span>
        <span className="joystick-dir joystick-dir--right" aria-hidden="true">
          R
        </span>

        <div className="joystick-crosshair" aria-hidden="true" />

        <div
          className={`joystick-knob ${isDragging ? 'joystick-knob--active' : ''}`}
          style={{
            transform: `translate3d(calc(-50% + ${knobOffset.px}px), calc(-50% + ${knobOffset.py}px), 0)`,
          }}
        >
          <span className="joystick-knob__core" />
        </div>
      </div>

      <p className="joystick-coords" aria-live="off">
        Steer {Math.round(readout.x * 100)}% · Throttle {Math.round(readout.y * 100)}%
      </p>
    </div>
  );
}
