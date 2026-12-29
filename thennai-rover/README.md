# Thennai Rover

Offline-first smart coconut farming rover app built with React, Vite, Capacitor (Android), and AWS serverless authentication.

## Auth setup

The authentication flow connects `app/src/pages/Login.jsx` and `app/src/services/auth.js` to Python AWS Lambda handlers in `cloud/auth/` backed by API Gateway, DynamoDB, and Amazon SES.

### 1. Backend environment & AWS resources (`cloud/auth/`)

1. Copy `cloud/auth/.env.example` to `cloud/auth/.env` (never commit `.env` or real secrets).
2. Verify your sender email address (or domain) in **Amazon SES** in your target AWS region (for example, `ap-south-1`). If SES is in sandbox mode, also verify recipient test emails.
3. Generate two strong random secrets (`JWT_SECRET` and `OTP_SECRET`).
4. Deploy the API Gateway, Lambda (`python3.12`), and DynamoDB tables (`UsersTable` with key `email`, `OtpsTable` with key `pk` and TTL attribute `ttl`) using AWS SAM from `cloud/auth/`:

   ```bash
   cd cloud/auth
   sam build
   sam deploy --guided
   ```

   Provide `SesFromEmail`, `JwtSecret`, `OtpSecret`, and `CorsAllowOrigin` when prompted. Note the `AuthApiUrl` output from the stack.

   > **Security notes:** Passwords are hashed with `bcrypt`. OTPs and reset tokens are stored only as HMAC-SHA256 hashes (`OTP_SECRET`). `forgot-password` always returns the same generic response regardless of whether an email exists, enforces per-IP and per-email rate limits (30 s cooldown, sliding window), and locks OTP verification for 15 minutes after 5 failed attempts.

### 2. Frontend environment & Android sync (`app/`)

1. Copy `app/.env.example` to `app/.env` and set `VITE_AUTH_API_URL` to your deployed `AuthApiUrl`:

   ```env
   VITE_AUTH_API_URL=https://xxxxxxxxxx.execute-api.ap-south-1.amazonaws.com
   ```

2. Install dependencies, build the web bundle, and sync Capacitor Android:

   ```bash
   cd app
   npm install
   npm run build
   npx cap sync android
   ```

3. Open Android Studio (`npx cap open android`) or run on a connected Android device.

### Auth Test Checklist

- [ ] **Login validation:** Invalid email or weak password (`< 8` chars, missing letter or number) shows inline errors and blocks submit.
- [ ] **Password visibility toggle:** Tapping `Show` / `Hide` reveals and hides the password on Login, Register, and Reset screens.
- [ ] **Register + welcome email:** Registering with a new email creates the user in DynamoDB, sends `"Welcome to Thennai Rover, <name>"` via SES, shows a success toast, and transitions to Login.
- [ ] **Offline guard:** Turning off internet on Login, Register, or Forgot Password shows `"Internet needed for this step"` and does not fail silently.
- [ ] **Offline session persistence & logout:** Logging in while online saves the JWT session in Capacitor `Preferences`; reopening the app offline restores the saved session, and tapping `Logout` clears the stored token.
- [ ] **Forgot password step 1 (neutral response):** Submitting any valid email sends a 6-digit OTP only if registered, while always showing the same generic confirmation message.
- [ ] **Forgot password step 2 (OTP UX & limits):** Typing auto-advances across the 6 boxes, pasting a 6-digit code fills all boxes, the 10-minute countdown ticks down, `Resend OTP` unlocks after 30 s, and 5 wrong attempts lock verification for 15 minutes.
- [ ] **Forgot password step 3 (password reset + email):** `Set password` stays disabled until the password meets strength rules and matches confirm password (live `"Passwords match"` / `"Passwords do not match"` feedback); submitting updates the bcrypt hash, marks the OTP single-use, and sends `"Your password was changed"` via SES.

## Online / Offline Mode Switcher

The app automatically switches between `online` and `offline` modes using `@capacitor/network` plus real round-trip latency probes to `VITE_HEALTH_URL` (15 s while `GOOD`, 5 s while `WEAK` or `OFFLINE`, 4 s timeout, 3-sample window, 3-sample hysteresis, immediate `OFFLINE` when the OS reports no network).

### Online / Offline Test Checklist

- [ ] **Airplane mode:** Enable Airplane mode on Android (or set DevTools Network to `Offline`). Confirm `ConnectionBadge` turns red (`Offline`) immediately, toast `"You are offline. Data is saved on the phone."` appears, cloud-only buttons (Login, Register, Forgot Password, Assistant) disable with `"Weak or no internet. Working offline."`, and Drive / STOP / cutter / battery / Work Logs continue working normally.
- [ ] **Weak Wi-Fi (DevTools throttle):** Throttle Network in Chrome DevTools (e.g. `Slow 3G` or `800–3000 ms` latency). Wait for 3 consecutive probes (~15 s) and confirm `ConnectionBadge` switches to amber (`Weak signal`), mode switches to offline without flickering on a single slow spike, and auto-sync does not run on `WEAK`.
- [ ] **Switching Wi-Fi to mobile data:** Switch from Wi-Fi to cellular data while keeping `Settings` open. Confirm `Network Type` updates (`wifi` -> `cellular`), a fresh probe runs, and mode stays `Online` when latency is `< 800 ms` or switches smoothly to `Weak signal` / `Offline` if cellular is poor.
- [ ] **Queue flush after reconnect:** While offline (or in `Always offline`), record Drive actions and Work-Hour logs. Confirm `Pending sync: N` increments. Reconnect to good internet (or switch `Settings` back to `Auto`) -> confirm `"Back online. Syncing N items..."` toast appears and queued items flush oldest-first until `Pending sync` clears.

## Rover Controller (Drive)

The landscape controller in `app/src/pages/Drive.jsx` always drives the rover over BLE (`app/src/services/bluetooth.js` + `app/src/services/bleConstants.js`) with or without internet, while optional live video (`VITE_VIDEO_URL`) only loads when connectivity is `GOOD`.

### Controller Test Checklist

- [ ] **Landscape lock & keep-awake:** Open `/drive` on Android and verify the screen locks to landscape, stays awake, and hides system bars; press `← Back` and verify orientation unlocks and system bars return.
- [ ] **BLE disconnect auto-stop:** While connected and steering/cutting, power off the ESP32 (or disconnect BLE) -> confirm joystick resets to zero, cutter turns OFF immediately, `BLE_DISCONNECT_AUTO_STOP` is logged locally, and the `Reconnect` button is shown.
- [ ] **Background / screen-lock auto-stop:** Press the Android Home or Power button while on `/drive` -> confirm `STOP` and `CUTTER off` are sent immediately and `BACKGROUND_AUTO_STOP` is saved locally.
- [ ] **Overload simulation:** Trigger an incoming `OVERLOAD` BLE notification (or in dev mode run `window.__thennaiBleDebug.simulateIncomingEvent('OVERLOAD')`) -> confirm motors & cutter stop, `"Motor overload. Stopped automatically"` banner appears, device vibrates, drive stays blocked for 3 s, and `"Clear & Resume"` is required.
- [ ] **Video shown online and hidden offline:** With `VITE_VIDEO_URL` set and `GOOD` internet, confirm the center stream shows `LIVE` + latency; switch to `Weak signal` or `Offline` and confirm no video is loaded and `"Video off. Bluetooth control active"` appears while controls stay active.
- [ ] **STOP + Reset flow:** Steer with the left thumb and tap the `>= 72 px` red `STOP` button simultaneously with the right thumb -> confirm instant full-screen red `"STOPPED"` state, cutter forced OFF, `STOP` logged, and driving blocked until `"Reset to Drive"` is pressed.
- [ ] **Work with blade removed:** Toggle `"Test Mode (Blade Removed)"` -> confirm the yellow test banner stays visible and drive/work-hour logs record normally.


