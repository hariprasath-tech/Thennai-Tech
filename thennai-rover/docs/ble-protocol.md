# Thennai Rover BLE Protocol

Line-delimited UTF-8 messages (`\n`-terminated) sent over the Nordic UART-style GATT service (`BLE_SERVICE_UUID`). Constants live in `app/src/constants/ble.js`.

## Outgoing Commands (App → ESP32)

| Command | Format | Description |
| --- | --- | --- |
| `DRIVE` | `DRIVE <x> <y>` | Manual steering (`-100..100`) and throttle (`-100..100`). |
| `CUTTER` | `CUTTER on [power]` / `CUTTER off` | Turn cutter ON (optionally with `0..100` power) or OFF. |
| `STOP` | `STOP` | Immediate emergency stop for drive motors and cutter. Sent on every available link. |
| `HEARTBEAT` | `HEARTBEAT` | Sent every `100 ms` while active. Firmware stops all motors if silent for `500 ms`. |
| `MODE` | `MODE manual` / `MODE auto` | Switch driving mode. |
| `ARM` | `ARM` | Arm autonomous system after two-step slider + confirm. |
| `DISARM` | `DISARM` | Disarm autonomous system and disable cutter in auto mode. |
| `FENCE_BEGIN` | `FENCE_BEGIN` | Start uploading field boundary and keep-out geofence. |
| `FENCE_POINT` | `FENCE_POINT <idx> <lat> <lon>` | Single vertex of geofence polygon (7 decimal places). |
| `FENCE_END` | `FENCE_END` | Finalize geofence upload; firmware enforces locally. |
| `WAYPOINT_BEGIN` | `WAYPOINT_BEGIN <count>` | Begin chunked mission waypoint upload. |
| `WAYPOINT` | `WAYPOINT <n> <lat> <lon>` | Mission waypoint `n` (app waits for `ACK WAYPOINT <n>`). |
| `WAYPOINT_END` | `WAYPOINT_END` | Finalize mission upload. |
| `MISSION` | `MISSION start\|pause\|resume\|stop\|rth` | Control autonomous mission lifecycle (`rth` = return to start). |

## Incoming Events & Telemetry (ESP32 → App)

| Event | Format | Description |
| --- | --- | --- |
| `GPS` | `GPS <lat> <lon> <fix> <sats> <hdop>` | Rover GNSS position (`fix`: `0` none, `1` 2D/3D, `2` DGPS/RTK). |
| `HEADING` | `HEADING <deg>` | Compass/IMU heading in degrees (`0..360`). |
| `SPEED` | `SPEED <mps>` | Ground speed in metres/second. |
| `BATTERY` | `BATTERY <0-100>` | Battery percentage (`<=20%` warn/RTH, `<=10%` cutter stop). |
| `MISSION_STATE` | `MISSION_STATE <state> [progress]` | Autonomous state (`idle`, `running`, `paused`, `completed`, `rth`, `stopped`). |
| `WAYPOINT_REACHED` | `WAYPOINT_REACHED <n>` | Rover arrived at waypoint index `n`. |
| `FENCE_BREACH` | `FENCE_BREACH` | Rover detected leaving geofence boundary or entering keep-out zone. |
| `GPS_LOST` | `GPS_LOST` | Rover lost valid GPS fix. |
| `OVERLOAD` | `OVERLOAD` / `MOTOR_OVERLOAD` / `OVERCURRENT` | Motor current overload; stops motors & cutter for `3 s` lockout. |
| `OBSTACLE` | `OBSTACLE` | Obstacle detected; stops rover safely. |
| `ACK` | `ACK <cmd> [index]` | Acknowledge received upload chunk or command. |
