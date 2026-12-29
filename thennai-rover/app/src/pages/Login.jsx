import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/Button.jsx';
import ConnectionBadge from '../components/ConnectionBadge.jsx';
import Input from '../components/Input.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import {
  getSession,
  isPasswordStrong,
  login,
  logout,
  register,
  requestOtp,
  resetPassword,
  validateEmail,
  validatePassword,
  verifyOtp,
} from '../services/auth.js';
import '../styles/login.css';

const OTP_LENGTH = 6;
const OTP_EXPIRY_SECONDS = 10 * 60;
const RESEND_COOLDOWN_SECONDS = 30;

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function Login() {
  const navigate = useNavigate();
  const { mode, isOnlineMode } = useConnectivity();
  const [screen, setScreen] = useState('login'); // login | register | forgot-email | forgot-otp | forgot-reset | session
  const [checkingSession, setCheckingSession] = useState(true);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'error' | 'success', message: string }

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginErrors, setLoginErrors] = useState({ email: '', password: '' });

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [regErrors, setRegErrors] = useState({
    name: '',
    email: '',
    password: '',
    confirm: '',
  });

  // Forgot password flow
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotEmailError, setForgotEmailError] = useState('');
  const [otpDigits, setOtpDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [otpError, setOtpError] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [resetToken, setResetToken] = useState('');

  // Forgot password step 3 (reset password)
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  const otpInputRefs = useRef([]);

  // Check stored offline session on mount
  useEffect(() => {
    let active = true;
    getSession()
      .then((stored) => {
        if (!active) return;
        if (stored && stored.token) {
          setSession(stored);
          setScreen('session');
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Auto-dismiss toast after 5s
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Countdown tick for OTP expiry (10 min) and resend cooldown (30s)
  useEffect(() => {
    if (screen !== 'forgot-otp') return undefined;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [screen]);

  // Focus first OTP box when entering OTP screen
  useEffect(() => {
    if (screen === 'forgot-otp') {
      const timer = window.setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [screen]);

  const showToast = (type, message) => {
    setToast({ type, message });
  };

  const switchScreen = (nextScreen) => {
    setToast(null);
    setScreen(nextScreen);
  };

  const otpSecondsLeft = Math.max(0, Math.ceil((otpExpiresAt - nowMs) / 1000));
  const resendSecondsLeft = Math.max(0, Math.ceil((resendAvailableAt - nowMs) / 1000));
  const otpValue = otpDigits.join('');
  const otpExpired = screen === 'forgot-otp' && otpExpiresAt > 0 && otpSecondsLeft <= 0;

  // Step 1: Login submit
  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    const emailErr = validateEmail(loginEmail);
    const passErr = validatePassword(loginPassword);

    if (emailErr || passErr) {
      setLoginErrors({ email: emailErr, password: passErr });
      return;
    }

    if (!isOnlineMode) {
      showToast('error', 'Good internet needed for this step');
      return;
    }

    setLoading(true);
    setToast(null);
    try {
      const result = await login({ email: loginEmail, password: loginPassword });
      setSession(result.session);
      setLoginPassword('');
      setScreen('session');
      showToast('success', 'Logged in successfully. Ready for offline use.');
    } catch (err) {
      showToast('error', err.message || 'Unable to log in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Register submit
  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    const nameTrimmed = regName.trim();
    const nameErr = nameTrimmed ? '' : 'Please enter your full name.';
    const emailErr = validateEmail(regEmail);
    const passErr = validatePassword(regPassword);
    const confirmErr =
      !regConfirm
        ? 'Please confirm your password.'
        : regConfirm !== regPassword
        ? 'Passwords do not match.'
        : '';

    if (nameErr || emailErr || passErr || confirmErr) {
      setRegErrors({
        name: nameErr,
        email: emailErr,
        password: passErr,
        confirm: confirmErr,
      });
      return;
    }

    if (!isOnlineMode) {
      showToast('error', 'Good internet needed for this step');
      return;
    }

    setLoading(true);
    setToast(null);
    try {
      await register({
        name: nameTrimmed,
        email: regEmail,
        password: regPassword,
      });
      setLoginEmail(regEmail.trim().toLowerCase());
      setLoginPassword('');
      setRegPassword('');
      setRegConfirm('');
      setScreen('login');
      showToast('success', 'Account created! A welcome email was sent. Please log in.');
    } catch (err) {
      showToast('error', err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password Step 1: Send OTP
  const sendOtpCode = async (emailToSend) => {
    if (!isOnlineMode) {
      showToast('error', 'Good internet needed for this step');
      return false;
    }

    setLoading(true);
    setToast(null);
    try {
      const response = await requestOtp({ email: emailToSend });
      const startedAt = Date.now();
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setOtpError('');
      setResetToken('');
      setOtpExpiresAt(startedAt + OTP_EXPIRY_SECONDS * 1000);
      setResendAvailableAt(startedAt + RESEND_COOLDOWN_SECONDS * 1000);
      setNowMs(startedAt);
      setScreen('forgot-otp');
      showToast(
        'success',
        response.message || 'If an account exists, a 6-digit code was sent to your email.'
      );
      return true;
    } catch (err) {
      showToast('error', err.message || 'Could not send OTP. Please try again.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmailSubmit = async (event) => {
    event.preventDefault();
    const emailErr = validateEmail(forgotEmail);
    if (emailErr) {
      setForgotEmailError(emailErr);
      return;
    }
    await sendOtpCode(forgotEmail);
  };

  // OTP 6-box keyboard & paste handlers
  const handleOtpBoxChange = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '');
    setOtpError('');

    if (!digits) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    // Handle multi-digit autofill/input into one box
    if (digits.length > 1) {
      const next = [...otpDigits];
      for (let offset = 0; offset < digits.length && index + offset < OTP_LENGTH; offset += 1) {
        next[index + offset] = digits[offset];
      }
      setOtpDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + digits.length);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digits[0];
    setOtpDigits(next);

    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, event) => {
    if (event.key === 'Backspace') {
      if (otpDigits[index]) {
        const next = [...otpDigits];
        next[index] = '';
        setOtpDigits(next);
      } else if (index > 0) {
        const next = [...otpDigits];
        next[index - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[index - 1]?.focus();
      }
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
      event.preventDefault();
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
      event.preventDefault();
    }
  };

  const handleOtpPaste = (event) => {
    const pasted = event.clipboardData?.getData('text') || '';
    const digits = pasted.replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!digits) return;
    event.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < digits.length; i += 1) {
      next[i] = digits[i];
    }
    setOtpDigits(next);
    setOtpError('');
    const focusIdx = Math.min(OTP_LENGTH - 1, digits.length - 1);
    otpInputRefs.current[focusIdx]?.focus();
  };

  // Forgot Password Step 2: Verify OTP
  const handleVerifyOtpSubmit = async (event) => {
    event.preventDefault();
    if (otpExpired) {
      setOtpError('This 6-digit code has expired. Tap Resend OTP for a new one.');
      return;
    }
    if (otpValue.length !== OTP_LENGTH) {
      setOtpError('Please enter all 6 digits from your email.');
      return;
    }
    if (!isOnlineMode) {
      showToast('error', 'Good internet needed for this step');
      return;
    }

    setLoading(true);
    setToast(null);
    try {
      const result = await verifyOtp({ email: forgotEmail, otp: otpValue });
      setResetToken(result.reset_token || result.resetToken || '');
      setNewPassword('');
      setConfirmNewPassword('');
      setScreen('forgot-reset');
      showToast('success', 'Code verified. Set your new password below.');
    } catch (err) {
      setOtpError(err.message || 'Incorrect code. Please try again.');
      showToast('error', err.message || 'Could not verify code.');
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password Step 3: Reset Password
  const newPasswordError = newPassword ? validatePassword(newPassword) : '';
  const hasBothResetPasswords = newPassword.length > 0 && confirmNewPassword.length > 0;
  const resetPasswordsMatch = hasBothResetPasswords && newPassword === confirmNewPassword;
  const canSubmitReset =
    isOnlineMode &&
    isPasswordStrong(newPassword) &&
    newPassword === confirmNewPassword &&
    !loading;

  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();
    if (!isOnlineMode) {
      showToast('error', 'Good internet needed for this step');
      return;
    }
    if (!canSubmitReset) return;

    setLoading(true);
    setToast(null);
    try {
      await resetPassword({
        email: forgotEmail,
        otp: otpValue,
        resetToken,
        newPassword,
      });
      setLoginEmail(forgotEmail.trim().toLowerCase());
      setLoginPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResetToken('');
      setScreen('login');
      showToast('success', 'Your password was changed. You can now log in.');
    } catch (err) {
      showToast('error', err.message || 'Could not update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await logout();
      setSession(null);
      setScreen('login');
      showToast('success', 'Logged out safely.');
    } finally {
      setLoading(false);
    }
  };

  const needsInternetScreen = screen !== 'session';

  return (
    <main className="auth-page">
      {/* Subtle forest & coconut frond background */}
      <div className="auth-bg-decor" aria-hidden="true">
        <div className="auth-bg-glow auth-bg-glow--top" />
        <div className="auth-bg-glow auth-bg-glow--bottom" />
        <svg className="auth-bg-palms" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
          <path
            d="M420 60 C340 50, 270 95, 220 175 C275 130, 345 100, 420 105 Z"
            fill="#A3E635"
          />
          <path
            d="M420 110 C335 125, 265 180, 240 265 C285 200, 348 160, 420 150 Z"
            fill="#A3E635"
          />
          <path
            d="M-20 710 C70 670, 145 695, 195 770 C130 730, 55 725, -20 755 Z"
            fill="#A3E635"
          />
          <path
            d="M-20 650 C65 605, 155 620, 215 695 C140 655, 65 655, -20 695 Z"
            fill="#A3E635"
          />
        </svg>
      </div>

      <div className="auth-shell">
        {toast ? (
          <div
            className={`auth-toast auth-toast--${toast.type}`}
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            <span>{toast.message}</span>
            <button
              type="button"
              className="auth-toast__close"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        ) : null}

        <section className="auth-card" aria-label="Thennai Rover Authentication">
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <ConnectionBadge />
          </div>

          <header className="auth-brand">
            <div className="auth-logo-badge" aria-hidden="true">
              <svg className="auth-logo-svg" viewBox="0 0 240 200">
                <circle cx="164" cy="58" r="18" fill="#A3E635" opacity="0.25" />
                <circle cx="164" cy="58" r="12" fill="#A3E635" />
                <path
                  d="M 18 162 L 154 162 Q 190 162 222 158"
                  fill="none"
                  stroke="#D1E3D6"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="M 150 161 C 152 132, 156 102, 145 73 L 153 72 C 165 102, 163 132, 162 161 Z"
                  fill="#F4F7F2"
                />
                <circle cx="143" cy="76" r="5" fill="#A3E635" />
                <circle cx="154" cy="77" r="5" fill="#A3E635" />
                <path
                  d="M 149 71 C 132 54, 108 52, 92 64 C 109 61, 129 63, 147 73 Z"
                  fill="#A3E635"
                />
                <path
                  d="M 148 71 C 138 47, 124 34, 106 33 C 121 41, 134 54, 146 72 Z"
                  fill="#A3E635"
                />
                <path
                  d="M 150 71 C 152 46, 165 32, 184 30 C 169 40, 158 53, 151 72 Z"
                  fill="#A3E635"
                />
                <path
                  d="M 150 71 C 169 54, 193 52, 209 64 C 192 61, 171 63, 151 73 Z"
                  fill="#A3E635"
                />
                <path d="M 43 136 L 51 121 L 96 121 L 106 136 Z" fill="#F4F7F2" />
                <rect x="78" y="99" width="18" height="10" rx="4" fill="#F4F7F2" />
                <circle cx="91" cy="104" r="2.6" fill="#A3E635" />
                <rect x="36" y="136" width="74" height="24" rx="12" fill="#F4F7F2" />
                <circle cx="49" cy="148" r="5.5" fill="#06210F" />
                <circle cx="73" cy="148" r="5.5" fill="#06210F" />
                <circle cx="97" cy="148" r="5.5" fill="#06210F" />
              </svg>
            </div>
            <span className="auth-brand__org">Thennai Tech</span>
            <h1 className="auth-brand__title">Thennai Rover</h1>
            <p className="auth-brand__tagline">Smart farming, even without internet</p>
          </header>

          {!isOnlineMode && needsInternetScreen ? (
            <div className="auth-offline-banner" role="status">
              <span className="auth-offline-dot" aria-hidden="true" />
              <span>
                Weak or no internet. Working offline. Good internet needed for this step.
              </span>
            </div>
          ) : null}

          {checkingSession ? (
            <p className="auth-step-desc" style={{ textAlign: 'center' }}>
              Checking saved session…
            </p>
          ) : null}

          {/* SCREEN 1: LOGIN */}
          {!checkingSession && screen === 'login' ? (
            <div key="login" className="auth-step">
              <div className="auth-step-header">
                <h2 className="auth-step-title">Farmer Login</h2>
                <p className="auth-step-desc">
                  Sign in once with internet. After that, you can open the app offline.
                </p>
              </div>

              <form className="auth-form" onSubmit={handleLoginSubmit} noValidate>
                <Input
                  label="Email"
                  type="email"
                  placeholder="farmer@example.com"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    if (loginErrors.email) {
                      setLoginErrors((prev) => ({ ...prev, email: '' }));
                    }
                  }}
                  error={loginErrors.email}
                  required
                />

                <Input
                  label="Password"
                  type={showLoginPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    if (loginErrors.password) {
                      setLoginErrors((prev) => ({ ...prev, password: '' }));
                    }
                  }}
                  error={loginErrors.password}
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showLoginPassword}
                    >
                      {showLoginPassword ? 'Hide' : 'Show'}
                    </button>
                  }
                />

                <div className="auth-link-row">
                  <button
                    type="button"
                    className="auth-link-btn"
                    onClick={() => {
                      setForgotEmail(loginEmail);
                      setForgotEmailError('');
                      switchScreen('forgot-email');
                    }}
                  >
                    Forgot password?
                  </button>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  disabled={!isOnlineMode}
                  icon={loading ? <span className="auth-spinner" /> : null}
                >
                  {loading ? 'Logging in…' : 'Login'}
                </Button>
              </form>

              <div className="auth-footer-nav">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => {
                    setRegErrors({ name: '', email: '', password: '', confirm: '' });
                    switchScreen('register');
                  }}
                >
                  New user? Register
                </button>
              </div>
            </div>
          ) : null}

          {/* SCREEN 2: REGISTER */}
          {!checkingSession && screen === 'register' ? (
            <div key="register" className="auth-step">
              <div className="auth-step-header">
                <h2 className="auth-step-title">Create Farmer Account</h2>
                <p className="auth-step-desc">
                  Register with your email to manage your Thennai Rover.
                </p>
              </div>

              <form className="auth-form" onSubmit={handleRegisterSubmit} noValidate>
                <Input
                  label="Full Name"
                  type="text"
                  placeholder="e.g. Muthuvel"
                  autoComplete="name"
                  value={regName}
                  onChange={(e) => {
                    setRegName(e.target.value);
                    if (regErrors.name) {
                      setRegErrors((prev) => ({ ...prev, name: '' }));
                    }
                  }}
                  error={regErrors.name}
                  required
                />

                <Input
                  label="Email"
                  type="email"
                  placeholder="farmer@example.com"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => {
                    setRegEmail(e.target.value);
                    if (regErrors.email) {
                      setRegErrors((prev) => ({ ...prev, email: '' }));
                    }
                  }}
                  error={regErrors.email}
                  required
                />

                <Input
                  label="Password"
                  type={showRegPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => {
                    setRegPassword(e.target.value);
                    if (regErrors.password) {
                      setRegErrors((prev) => ({ ...prev, password: '' }));
                    }
                  }}
                  error={regErrors.password}
                  hint="Minimum 8 characters with at least one letter and one number."
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showRegPassword}
                    >
                      {showRegPassword ? 'Hide' : 'Show'}
                    </button>
                  }
                />

                <Input
                  label="Confirm Password"
                  type={showRegConfirm ? 'text' : 'password'}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={regConfirm}
                  onChange={(e) => {
                    setRegConfirm(e.target.value);
                    if (regErrors.confirm) {
                      setRegErrors((prev) => ({ ...prev, confirm: '' }));
                    }
                  }}
                  error={regErrors.confirm}
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowRegConfirm((prev) => !prev)}
                      aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      aria-pressed={showRegConfirm}
                    >
                      {showRegConfirm ? 'Hide' : 'Show'}
                    </button>
                  }
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  disabled={!isOnlineMode}
                  icon={loading ? <span className="auth-spinner" /> : null}
                >
                  {loading ? 'Creating account…' : 'Register'}
                </Button>
              </form>

              <div className="auth-footer-nav">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchScreen('login')}
                >
                  Already have an account? Login
                </button>
              </div>
            </div>
          ) : null}

          {/* SCREEN 3: FORGOT PASSWORD STEP 1 (EMAIL) */}
          {!checkingSession && screen === 'forgot-email' ? (
            <div key="forgot-email" className="auth-step">
              <div className="auth-step-header">
                <span className="auth-step-badge">Step 1 of 3</span>
                <h2 className="auth-step-title">Reset Password</h2>
                <p className="auth-step-desc">
                  Enter your account email and we will send a 6-digit OTP code.
                </p>
              </div>

              <form className="auth-form" onSubmit={handleForgotEmailSubmit} noValidate>
                <Input
                  label="Email"
                  type="email"
                  placeholder="farmer@example.com"
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => {
                    setForgotEmail(e.target.value);
                    if (forgotEmailError) setForgotEmailError('');
                  }}
                  error={forgotEmailError}
                  required
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  disabled={!isOnlineMode}
                  icon={loading ? <span className="auth-spinner" /> : null}
                >
                  {loading ? 'Sending OTP…' : 'Send OTP'}
                </Button>
              </form>

              <div className="auth-footer-nav">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchScreen('login')}
                >
                  Back to Login
                </button>
              </div>
            </div>
          ) : null}

          {/* SCREEN 4: FORGOT PASSWORD STEP 2 (6-DIGIT OTP) */}
          {!checkingSession && screen === 'forgot-otp' ? (
            <div key="forgot-otp" className="auth-step">
              <div className="auth-step-header">
                <span className="auth-step-badge">Step 2 of 3</span>
                <h2 className="auth-step-title">Enter 6-Digit OTP</h2>
                <p className="auth-step-desc">
                  Enter the code sent to <strong>{forgotEmail.trim().toLowerCase()}</strong>.
                </p>
              </div>

              <form className="auth-form" onSubmit={handleVerifyOtpSubmit} noValidate>
                <fieldset className="otp-fieldset">
                  <legend className="otp-label">6-Digit Verification Code</legend>

                  <div className="otp-boxes" onPaste={handleOtpPaste}>
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          otpInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        className="otp-box"
                        aria-label={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                        value={digit}
                        onChange={(e) => handleOtpBoxChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      />
                    ))}
                  </div>

                  {otpError ? (
                    <p className="ui-field__error" role="alert">
                      {otpError}
                    </p>
                  ) : null}

                  <div className="otp-meta">
                    <span
                      className={`otp-countdown ${
                        otpExpired ? 'otp-countdown--expired' : ''
                      }`}
                    >
                      {otpExpired
                        ? 'Code expired'
                        : `Code expires in ${formatCountdown(otpSecondsLeft)}`}
                    </span>

                    <button
                      type="button"
                      className="auth-link-btn"
                      disabled={resendSecondsLeft > 0 || loading || !isOnlineMode}
                      onClick={() => sendOtpCode(forgotEmail)}
                    >
                      {resendSecondsLeft > 0
                        ? `Resend OTP in ${resendSecondsLeft}s`
                        : 'Resend OTP'}
                    </button>
                  </div>
                </fieldset>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  disabled={otpValue.length !== OTP_LENGTH || otpExpired || !isOnlineMode}
                  icon={loading ? <span className="auth-spinner" /> : null}
                >
                  {loading ? 'Verifying…' : 'Verify OTP'}
                </Button>
              </form>

              <div className="auth-footer-nav">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchScreen('forgot-email')}
                >
                  Use a different email
                </button>
              </div>
            </div>
          ) : null}

          {/* SCREEN 5: FORGOT PASSWORD STEP 3 (SET NEW PASSWORD) */}
          {!checkingSession && screen === 'forgot-reset' ? (
            <div key="forgot-reset" className="auth-step">
              <div className="auth-step-header">
                <span className="auth-step-badge">Step 3 of 3</span>
                <h2 className="auth-step-title">Set New Password</h2>
                <p className="auth-step-desc">
                  Choose a strong password for your Thennai Rover account.
                </p>
              </div>

              <form className="auth-form" onSubmit={handleResetPasswordSubmit} noValidate>
                <Input
                  label="New Password"
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  error={newPasswordError}
                  hint="Minimum 8 characters with at least one letter and one number."
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      aria-pressed={showNewPassword}
                    >
                      {showNewPassword ? 'Hide' : 'Show'}
                    </button>
                  }
                />

                <Input
                  label="Confirm New Password"
                  type={showConfirmNewPassword ? 'text' : 'password'}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                      aria-label={
                        showConfirmNewPassword
                          ? 'Hide confirm password'
                          : 'Show confirm password'
                      }
                      aria-pressed={showConfirmNewPassword}
                    >
                      {showConfirmNewPassword ? 'Hide' : 'Show'}
                    </button>
                  }
                />

                {hasBothResetPasswords ? (
                  <p
                    className={`password-match ${
                      resetPasswordsMatch ? 'password-match--ok' : 'password-match--bad'
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    {resetPasswordsMatch ? 'Passwords match' : 'Passwords do not match'}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  disabled={!canSubmitReset}
                  icon={loading ? <span className="auth-spinner" /> : null}
                >
                  {loading ? 'Saving password…' : 'Set password'}
                </Button>
              </form>

              <div className="auth-footer-nav">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchScreen('login')}
                >
                  Back to Login
                </button>
              </div>
            </div>
          ) : null}

          {/* SAVED OFFLINE SESSION VIEW */}
          {!checkingSession && screen === 'session' && session ? (
            <div key="session" className="auth-step">
              <div className="auth-step-header">
                <span className="auth-step-badge">
                  {mode === 'online' ? 'Signed In' : 'Offline Mode Ready'}
                </span>
                <h2 className="auth-step-title">
                  Welcome{session.user?.name ? `, ${session.user.name}` : ''}
                </h2>
                <p className="auth-step-desc">
                  Your session is saved securely on this device, so you can open Thennai Rover
                  even without internet.
                </p>
              </div>

              <div className="session-box">
                {session.user?.name ? (
                  <div className="session-row">
                    <span className="session-row__label">Farmer</span>
                    <span className="session-row__value">{session.user.name}</span>
                  </div>
                ) : null}
                {session.user?.email ? (
                  <div className="session-row">
                    <span className="session-row__label">Email</span>
                    <span className="session-row__value">{session.user.email}</span>
                  </div>
                ) : null}
                <div className="session-row">
                  <span className="session-row__label">App Mode</span>
                  <span className="session-row__value">
                    {mode === 'online' ? 'Online' : 'Offline (Saved Session)'}
                  </span>
                </div>
              </div>

              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => navigate('/home')}
              >
                Open Rover Dashboard
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                loading={loading}
                onClick={handleLogout}
              >
                {loading ? 'Logging out…' : 'Logout'}
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
