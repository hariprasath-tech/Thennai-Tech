# Thennai Rover Backend API Reference

Base URL (local Docker runner): `http://localhost:3000`
Base URL (AWS HTTP API): `https://<api-id>.execute-api.ap-south-1.amazonaws.com`

All error responses return JSON:

```json
{ "code": "ERROR_CODE", "message": "Human-readable explanation" }
```

Common codes: `UNAUTHORIZED` (401), `TOKEN_EXPIRED` (401), `FORBIDDEN` (403), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `LIMIT_REACHED` (429), `SERVICE_PAUSED` (503).

---

## 1. `GET /health` (No auth)

Response `200 OK`:
```json
{ "ok": true, "time": 1735455000000 }
```

---

## 2. Auth (`/auth/*`, No auth)

- `POST /auth/register`: `{ "name", "email", "password", "language": "en"|"ta" }` -> `201`
- `POST /auth/login`: `{ "email", "password" }` -> `200` `{ "token": "<jwt>", "user": {...} }`
- `POST /auth/forgot-password`: `{ "email", "language" }` -> `200` (identical message for known & unknown emails)
- `POST /auth/verify-otp`: `{ "email", "otp" }` -> `200` `{ "verified": true, "reset_token": "..." }`
- `POST /auth/reset-password`: `{ "email", "reset_token", "new_password", "language" }` -> `200`

---

## 3. `POST /sync` (JWT required)

Max 100 items and 256 KB per request. Idempotent by client `id`; newer `updatedAt` wins (LWW).

Request:
```json
{
  "items": [
    {
      "id": "field-uuid-1",
      "type": "field",
      "version": 1,
      "createdAt": 1735455000000,
      "updatedAt": 1735455000000,
      "payload": { "name": "North Block", "areaSqM": 2840 }
    }
  ]
}
```

Allowed types: `field`, `mission`, `gps_trail`, `coverage`, `work_log`, `rover_event`, `setting`.

Response `200 OK`:
```json
{
  "results": [{ "id": "field-uuid-1", "status": "stored", "reason": "" }],
  "stored": 1,
  "duplicates": 0,
  "rejected": 0
}
```

---

## 4. `GET /sync?since=<epoch>&type=<optional>&limit=<1-100>&cursor=<optional>` (JWT required)

Response `200 OK`:
```json
{ "items": [...], "nextCursor": null }
```

---

## 5. `POST /chat` (JWT required)

Accepts last 10 messages, language code, and compact `appContext` (`mode`, `battery`, `connection`). Rate limited to 20 requests / 10 minutes per user, plus daily per-user and global caps.

Request:
```json
{
  "messages": [{ "role": "user", "content": "What is my battery?" }],
  "language": "en",
  "appContext": { "mode": "manual", "battery": 78, "connection": "online" }
}
```

Response `200 OK`:
```json
{ "reply": "Your rover battery is currently 78%...", "language": "en" }
```

---

## 6. `POST /log-error` (No JWT, protected)

Max 20 KB. Scrubs emails, passwords, tokens, OTPs, and phone numbers. Deduplicates identical errors for 10 minutes. Rate limits per IP and per `installId`. Stored with 30-day TTL. Sends best-effort alert email to `ALERT_EMAIL`.

Request:
```json
{
  "level": "error",
  "name": "BleTimeout",
  "message": "Connection dropped",
  "stack": "...",
  "version": "1.0.0",
  "installId": "device-uuid",
  "extra": {}
}
```

Response `202 Accepted` (or `200` if deduplicated):
```json
{ "accepted": true, "id": "uuid", "deduplicated": false }
```

---

## 7. `GET /me` and `PATCH /me` (JWT required)

```json
{ "userId": "uuid", "name": "Ravi", "farmName": "Green Palm", "phone": "+91 9876543210", "updatedAt": 1735455000 }
```

---

## 8. `GET /logs/summary` (JWT required)

```json
{
  "today": { "workHours": 0.5, "areaSqM": 1000, "missions": 1, "stops": 1 },
  "week":  { "workHours": 1.25, "areaSqM": 2400, "missions": 3, "stops": 2 }
}
```

---

## 9. Admin Read API (JWT with `role: "admin"` or `admin: true`)

- `GET /admin/users/summary` -> `{ "activeUsers": 10, "totalMissions": 42, "totalWorkLogs": 65 }`
- `GET /admin/errors?limit=25&cursor=<optional>` -> `{ "errors": [...], "nextCursor": null }`
