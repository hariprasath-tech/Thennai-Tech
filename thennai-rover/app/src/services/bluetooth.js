import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';
import {
  BLE_COMMANDS,
  BLE_DEVICE_NAME_PREFIX,
  BLE_RX_CHAR_UUID,
  BLE_SERVICE_UUID,
  BLE_TX_CHAR_UUID,
  formatCutterCommand,
  formatDriveCommand,
  parseIncomingBleMessage,
} from './bleConstants.js';

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

function encodeCommand(text) {
  const line = `${text}\n`;
  if (encoder) {
    return new DataView(encoder.encode(line).buffer);
  }
  const bytes = new Uint8Array(line.length);
  for (let i = 0; i < line.length; i += 1) {
    bytes[i] = line.charCodeAt(i) & 0xff;
  }
  return new DataView(bytes.buffer);
}

function decodeValue(dataView) {
  if (!dataView) return '';
  if (decoder) {
    return decoder.decode(dataView);
  }
  let out = '';
  for (let i = 0; i < dataView.byteLength; i += 1) {
    out += String.fromCharCode(dataView.getUint8(i));
  }
  return out;
}

class RoverBleService {
  constructor() {
    this.status = 'disconnected'; // disconnected | connecting | connected | error
    this.deviceId = null;
    this.deviceName = '';
    this.error = '';
    this.transport = null; // 'capacitor' | 'web' | null
    this.webDevice = null;
    this.webRxChar = null;
    this.webTxChar = null;
    this.initialized = false;
    this.statusListeners = new Set();
    this.eventListeners = new Set();
    this.disconnectListeners = new Set();
  }

  getSnapshot() {
    return {
      status: this.status,
      connected: this.status === 'connected',
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      error: this.error,
    };
  }

  emitStatus() {
    const snap = this.getSnapshot();
    this.statusListeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  emitEvent(parsedEvent) {
    if (!parsedEvent) return;
    this.eventListeners.forEach((fn) => {
      try {
        fn(parsedEvent);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  emitDisconnect(reason = 'Bluetooth connection lost') {
    this.status = 'disconnected';
    this.error = reason;
    this.webRxChar = null;
    this.webTxChar = null;
    this.emitStatus();
    this.disconnectListeners.forEach((fn) => {
      try {
        fn(reason);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  subscribeStatus(listener) {
    this.statusListeners.add(listener);
    listener(this.getSnapshot());
    return () => this.statusListeners.delete(listener);
  }

  subscribeEvents(listener) {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  subscribeDisconnect(listener) {
    this.disconnectListeners.add(listener);
    return () => this.disconnectListeners.delete(listener);
  }

  async ensureInitialized() {
    if (this.initialized) return;
    if (Capacitor.isNativePlatform()) {
      await BleClient.initialize({ androidNeverForLocation: true });
    }
    this.initialized = true;
  }

  handleIncomingDataView = (value) => {
    const raw = decodeValue(value);
    raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const parsed = parseIncomingBleMessage(line);
        if (parsed) {
          this.emitEvent(parsed);
        }
      });
  };

  async connect(preferredDeviceId = null) {
    this.status = 'connecting';
    this.error = '';
    this.emitStatus();

    try {
      await this.ensureInitialized();

      if (Capacitor.isNativePlatform()) {
        let targetId = preferredDeviceId || this.deviceId;
        let targetName = this.deviceName;

        if (!targetId) {
          const device = await BleClient.requestDevice({
            services: [BLE_SERVICE_UUID],
            optionalServices: [BLE_SERVICE_UUID],
            namePrefix: BLE_DEVICE_NAME_PREFIX,
          });
          targetId = device.deviceId;
          targetName = device.name || 'Thennai Rover';
        }

        await BleClient.connect(targetId, () => {
          this.emitDisconnect('Rover Bluetooth disconnected.');
        });

        await BleClient.startNotifications(
          targetId,
          BLE_SERVICE_UUID,
          BLE_TX_CHAR_UUID,
          this.handleIncomingDataView
        );

        this.transport = 'capacitor';
        this.deviceId = targetId;
        this.deviceName = targetName || 'Thennai Rover';
        this.status = 'connected';
        this.error = '';
        this.emitStatus();
        return { ok: true, deviceName: this.deviceName };
      }

      if (typeof navigator !== 'undefined' && navigator.bluetooth) {
        const device = await navigator.bluetooth.requestDevice({
          filters: [{ namePrefix: BLE_DEVICE_NAME_PREFIX }],
          optionalServices: [BLE_SERVICE_UUID],
        });

        const onGattDisconnected = () => {
          this.emitDisconnect('Rover Bluetooth disconnected.');
        };
        device.addEventListener('gattserverdisconnected', onGattDisconnected);

        const server = await device.gatt.connect();
        const service = await server.getPrimaryService(BLE_SERVICE_UUID);
        const rxChar = await service.getCharacteristic(BLE_RX_CHAR_UUID);
        const txChar = await service.getCharacteristic(BLE_TX_CHAR_UUID);

        await txChar.startNotifications();
        txChar.addEventListener('characteristicvaluechanged', (ev) => {
          this.handleIncomingDataView(ev.target.value);
        });

        this.transport = 'web';
        this.webDevice = device;
        this.webRxChar = rxChar;
        this.webTxChar = txChar;
        this.deviceId = device.id;
        this.deviceName = device.name || 'Thennai Rover';
        this.status = 'connected';
        this.error = '';
        this.emitStatus();
        return { ok: true, deviceName: this.deviceName };
      }

      throw new Error('Bluetooth LE is only available on Android or Chrome Web Bluetooth.');
    } catch (err) {
      const msg = err?.message || 'Unable to connect to rover over Bluetooth.';
      this.status = 'error';
      this.error = msg;
      this.emitStatus();
      return { ok: false, error: msg };
    }
  }

  async reconnect() {
    return this.connect(this.deviceId);
  }

  async disconnect() {
    try {
      if (this.transport === 'capacitor' && this.deviceId) {
        await BleClient.stopNotifications(
          this.deviceId,
          BLE_SERVICE_UUID,
          BLE_TX_CHAR_UUID
        ).catch(() => {});
        await BleClient.disconnect(this.deviceId).catch(() => {});
      } else if (this.transport === 'web' && this.webDevice?.gatt?.connected) {
        this.webDevice.gatt.disconnect();
      }
    } finally {
      this.status = 'disconnected';
      this.error = '';
      this.webRxChar = null;
      this.webTxChar = null;
      this.emitStatus();
    }
  }

  async sendCommand(commandText) {
    if (this.status !== 'connected') {
      return { ok: false, error: 'Bluetooth not connected' };
    }

    const payload = encodeCommand(commandText);
    try {
      if (this.transport === 'capacitor' && this.deviceId) {
        try {
          await BleClient.writeWithoutResponse(
            this.deviceId,
            BLE_SERVICE_UUID,
            BLE_RX_CHAR_UUID,
            payload
          );
        } catch {
          await BleClient.write(
            this.deviceId,
            BLE_SERVICE_UUID,
            BLE_RX_CHAR_UUID,
            payload
          );
        }
        return { ok: true };
      }

      if (this.transport === 'web' && this.webRxChar) {
        if (typeof this.webRxChar.writeValueWithoutResponse === 'function') {
          await this.webRxChar.writeValueWithoutResponse(payload.buffer);
        } else {
          await this.webRxChar.writeValue(payload.buffer);
        }
        return { ok: true };
      }

      return { ok: false, error: 'No active Bluetooth transport' };
    } catch (err) {
      const msg = err?.message || 'Failed to send Bluetooth command.';
      this.error = msg;
      this.emitStatus();
      return { ok: false, error: msg };
    }
  }

  sendDrive(x, y) {
    return this.sendCommand(formatDriveCommand(x, y));
  }

  sendCutter(isOn, powerPct = null) {
    return this.sendCommand(formatCutterCommand(isOn, powerPct));
  }

  sendStop() {
    return this.sendCommand(BLE_COMMANDS.STOP);
  }

  sendHeartbeat() {
    return this.sendCommand(BLE_COMMANDS.HEARTBEAT);
  }

  /** Test/simulation hook for incoming firmware events */
  simulateIncomingEvent(rawMessage) {
    const parsed = parseIncomingBleMessage(rawMessage);
    if (parsed) {
      this.emitEvent(parsed);
    }
  }
}

export const bluetoothService = new RoverBleService();
export default bluetoothService;
