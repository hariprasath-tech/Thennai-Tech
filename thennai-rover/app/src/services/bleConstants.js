/**
 * Shared BLE protocol constants for Thennai Rover (ESP32 firmware + mobile app).
 * Keep command and event strings in sync with firmware/ble_protocol.
 */

export const BLE_SERVICE_UUID =
  (import.meta.env.VITE_BLE_SERVICE_UUID || '').trim() ||
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e';

export const BLE_RX_CHAR_UUID =
  (import.meta.env.VITE_BLE_RX_CHAR_UUID || '').trim() ||
  '6e400002-b5a3-f393-e0a9-e50e24dcca9e';

export const BLE_TX_CHAR_UUID =
  (import.meta.env.VITE_BLE_TX_CHAR_UUID || '').trim() ||
  '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const BLE_DEVICE_NAME_PREFIX = 'Thennai';

export const BLE_COMMANDS = {
  DRIVE: 'DRIVE',
  CUTTER: 'CUTTER',
  CUTTER_POWER: 'CUTTER_POWER',
  STOP: 'STOP',
  HEARTBEAT: 'HEARTBEAT',
};

export const BLE_EVENTS = {
  OVERLOAD: 'OVERLOAD',
  MOTOR_OVERLOAD: 'MOTOR_OVERLOAD',
  OVERCURRENT: 'OVERCURRENT',
  OBSTACLE: 'OBSTACLE',
  BATTERY: 'BATTERY',
};

export const BLE_TIMINGS = {
  HEARTBEAT_INTERVAL_MS: 100,
  FIRMWARE_WATCHDOG_MS: 500,
  JOYSTICK_SEND_INTERVAL_MS: 50, // ~20 Hz
  JOYSTICK_DEAD_ZONE: 0.1,
  CUTTER_HOLD_CONFIRM_MS: 1000,
  OVERLOAD_LOCKOUT_MS: 3000,
  LOW_BATTERY_WARN_PCT: 20,
  LOW_BATTERY_CUTTER_STOP_PCT: 10,
};

export function formatDriveCommand(x, y) {
  const scaledX = Math.max(-100, Math.min(100, Math.round(Number(x || 0) * 100)));
  const scaledY = Math.max(-100, Math.min(100, Math.round(Number(y || 0) * 100)));
  return `${BLE_COMMANDS.DRIVE} ${scaledX} ${scaledY}`;
}

export function formatCutterCommand(isOn, powerPct = null) {
  const stateToken = isOn ? 'on' : 'off';
  if (isOn && powerPct !== null && powerPct !== undefined) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(powerPct))));
    return `${BLE_COMMANDS.CUTTER} ${stateToken} ${clamped}`;
  }
  return `${BLE_COMMANDS.CUTTER} ${stateToken}`;
}

export function parseIncomingBleMessage(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/\s+/);
  const head = parts[0].toUpperCase();

  if (
    head === BLE_EVENTS.OVERLOAD ||
    head === BLE_EVENTS.MOTOR_OVERLOAD ||
    head === BLE_EVENTS.OVERCURRENT
  ) {
    return { type: BLE_EVENTS.OVERLOAD, raw: trimmed };
  }

  if (head === BLE_EVENTS.OBSTACLE) {
    return { type: BLE_EVENTS.OBSTACLE, raw: trimmed };
  }

  if (head === BLE_EVENTS.BATTERY) {
    const level = Number.parseInt(parts[1], 10);
    if (!Number.isNaN(level)) {
      return {
        type: BLE_EVENTS.BATTERY,
        value: Math.max(0, Math.min(100, level)),
        raw: trimmed,
      };
    }
  }

  return { type: 'UNKNOWN', raw: trimmed };
}
