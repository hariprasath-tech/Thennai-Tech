import { useRef } from 'react';

/**
 * Fixed right-thumb EMERGENCY STOP button (>= 72 px touch target).
 * Fires immediately on pointerDown so multi-touch left steering never delays STOP.
 */
export default function StopButton({ onStop, disabled = false }) {
  const triggeredAtRef = useRef(0);

  const triggerStop = () => {
    if (disabled) return;
    const now = Date.now();
    // Prevent duplicate fire when both pointerDown and click fire on the same tap
    if (now - triggeredAtRef.current < 250) return;
    triggeredAtRef.current = now;
    if (typeof onStop === 'function') {
      onStop();
    }
  };

  return (
    <button
      type="button"
      className="emergency-stop-btn"
      onPointerDown={(e) => {
        e.preventDefault();
        triggerStop();
      }}
      onClick={triggerStop}
      disabled={disabled}
      aria-label="Emergency Stop rover and cutter immediately"
    >
      <svg
        className="emergency-stop-btn__icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        aria-hidden="true"
      >
        <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
        <rect x="8.5" y="8.5" width="7" height="7" fill="currentColor" stroke="none" />
      </svg>
      <span className="emergency-stop-btn__label">STOP</span>
    </button>
  );
}
