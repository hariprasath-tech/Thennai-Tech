import { Preferences } from '@capacitor/preferences';

const SESSION_STORAGE_KEY = 'thennai_auth_session';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_HAS_LETTER = /[A-Za-z]/;
const PASSWORD_HAS_NUMBER = /\d/;

export class AuthError extends Error {
  constructor(message, code = 'API_ERROR', status = 0) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
  }
}

export function isOnline() {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true;
  }
  return navigator.onLine;
}

export function validateEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) {
    return 'Please enter your email address.';
  }
  if (!EMAIL_PATTERN.test(normalized)) {
    return 'Please enter a valid email address (example: farmer@example.com).';
  }
  return '';
}

export function validatePassword(password) {
  const value = String(password || '');
  if (!value) {
    return 'Please enter a password.';
  }
  if (
    value.length < 8 ||
    !PASSWORD_HAS_LETTER.test(value) ||
    !PASSWORD_HAS_NUMBER.test(value)
  ) {
    return 'Password must be at least 8 characters and include a letter and a number.';
  }
  return '';
}

export function isPasswordStrong(password) {
  return validatePassword(password) === '';
}

function getApiBaseUrl() {
  const raw = import.meta.env.VITE_AUTH_API_URL || '';
  return raw.trim().replace(/\/+$/, '');
}

async function postAuth(path, payload) {
  if (!isOnline()) {
    throw new AuthError('Internet needed for this step', 'OFFLINE');
  }

  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new AuthError(
      'Auth API URL is not configured. Set VITE_AUTH_API_URL in app/.env.',
      'CONFIG_MISSING'
    );
  }

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    if (!isOnline()) {
      throw new AuthError('Internet needed for this step', 'OFFLINE');
    }
    throw new AuthError(
      'Internet needed for this step. Unable to reach the server.',
      'OFFLINE'
    );
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    const message =
      data.error ||
      data.message ||
      'Something went wrong. Please check your details and try again.';
    throw new AuthError(message, data.code || 'API_ERROR', response.status);
  }

  return data;
}

export async function saveSession(session) {
  const record = {
    token: session.token,
    user: session.user || null,
    savedAt: new Date().toISOString(),
  };
  await Preferences.set({
    key: SESSION_STORAGE_KEY,
    value: JSON.stringify(record),
  });
  return record;
}

export async function getSession() {
  try {
    const { value } = await Preferences.get({ key: SESSION_STORAGE_KEY });
    if (!value) return null;
    const parsed = JSON.parse(value);
    if (!parsed || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function logout() {
  await Preferences.remove({ key: SESSION_STORAGE_KEY });
}

export async function register({ name, email, password }) {
  return postAuth('/auth/register', {
    name: String(name || '').trim(),
    email: String(email || '').trim().toLowerCase(),
    password,
  });
}

export async function login({ email, password }) {
  const data = await postAuth('/auth/login', {
    email: String(email || '').trim().toLowerCase(),
    password,
  });

  if (!data.token) {
    throw new AuthError('Login response did not include a session token.', 'API_ERROR');
  }

  const session = await saveSession({
    token: data.token,
    user: data.user || { email: String(email || '').trim().toLowerCase() },
  });

  return {
    ...data,
    session,
  };
}

export async function requestOtp({ email }) {
  return postAuth('/auth/forgot-password', {
    email: String(email || '').trim().toLowerCase(),
  });
}

export async function verifyOtp({ email, otp }) {
  return postAuth('/auth/verify-otp', {
    email: String(email || '').trim().toLowerCase(),
    otp: String(otp || '').trim(),
  });
}

export async function resetPassword({ email, otp, resetToken, newPassword }) {
  return postAuth('/auth/reset-password', {
    email: String(email || '').trim().toLowerCase(),
    otp: String(otp || '').trim(),
    reset_token: resetToken,
    new_password: newPassword,
  });
}
