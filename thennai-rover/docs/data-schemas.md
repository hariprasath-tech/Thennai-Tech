# Thennai Rover Sync Data Schemas

All offline-created items are queued in `sync_queue` and uploaded oldest-first to `VITE_SYNC_API_URL` only when connectivity status is `GOOD`. Future AWS IoT Core MQTT topics can reuse the same JSON payloads.

## Field (`type: "field"`)

```json
{
  "id": "uuid-v4",
  "name": "North Coconut Block",
  "boundary": [
    { "lat": 10.66012, "lon": 77.01105 },
    { "lat": 10.66052, "lon": 77.01105 },
    { "lat": 10.66052, "lon": 77.01165 },
    { "lat": 10.66012, "lon": 77.01165 }
  ],
  "keepOuts": [
    {
      "id": "zone-1",
      "name": "Well",
      "points": [
        { "lat": 10.66028, "lon": 77.01130 },
        { "lat": 10.66034, "lon": 77.01130 },
        { "lat": 10.66034, "lon": 77.01136 },
        { "lat": 10.66028, "lon": 77.01136 }
      ]
    }
  ],
  "areaSqM": 2840,
  "updatedAt": 1735455000000
}
```

## Mission (`type: "mission"`)

```json
{
  "id": "uuid-v4",
  "fieldId": "field-uuid",
  "fieldName": "North Coconut Block",
  "mode": "lawnmower",
  "rowSpacingM": 2.5,
  "headingDeg": 0,
  "waypoints": [
    { "index": 0, "lat": 10.66014, "lon": 77.01108 }
  ],
  "distanceM": 1120,
  "areaSqM": 2840,
  "estimatedSec": 1860,
  "startedAt": 1735455000000,
  "endedAt": 1735456850000,
  "durationSec": 1850,
  "batteryStartPct": 88,
  "batteryEndPct": 64,
  "batteryUsedPct": 24,
  "coverageAreaSqM": 2410,
  "trail": [
    { "lat": 10.66014, "lon": 77.01108, "cutterOn": true, "t": 1735455000000 }
  ],
  "stops": [
    { "reason": "OBSTACLE", "at": 1735455900000 }
  ],
  "status": "completed"
}
```

## Work / Safety Log (`type: "work_log"` | `"rover_event"`)

```json
{
  "id": "uuid-v4",
  "type": "work_log",
  "payload": {
    "localLogId": "log-uuid",
    "hours": 0.51,
    "durationSec": 1850,
    "notes": "Autonomous mission completed",
    "batteryPct": 64,
    "createdAt": 1735456850000
  },
  "createdAt": 1735456850000
}
```
