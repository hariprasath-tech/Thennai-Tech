import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import loginFarmBg from '../assets/coconut-login-bg.webp';
import roverLogo from '../assets/icon/thennai-rover-icon.svg';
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

function MailIcon() {
  return (
    <svg
      className="auth-input-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      className="auth-input-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      className="auth-input-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </svg>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const { mode, isOnlineMode } = useConnectivity();
  const [screen, setScreen] = useState('login'); // login | register | forgot-email | forgot-otp | forgot-reset | session
  const [checkingSession, setCheckingSession] = useState(true);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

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

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (screen !== 'forgot-otp') return undefined;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [screen]);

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

  const handleOtpBoxChange = (index, rawValue) => {
    const digits = rawValue.replace(/\D/g, '');
    setOtpError('');

    if (!digits) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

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
      {/* Full-bleed aerial coconut farm background */}
      <div className="auth-bg-decor" aria-hidden="true">
        <img className="auth-bg-img" src={loginFarmBg} alt="" />
        <div className="auth-bg-scrim" />
      </div>

      <div className="auth-shell">
        <div className="auth-topbar">
          <div className="auth-top-brand">
            <img className="auth-top-brand__icon" src={roverLogo} alt="" />
            <span>Thennai Rover</span>
          </div>
          <ConnectionBadge />
        </div>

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
              <header className="auth-step-header">
                <h1 className="auth-step-title">Welcome Back</h1>
                <p className="auth-step-desc">Sign in to your account</p>
              </header>

              <form className="auth-form" onSubmit={handleLoginSubmit} noValidate>
                <Input
                  label="Email"
                  type="email"
                  placeholder="Enter your email"
                  autoComplete="email"
                  prefix={<MailIcon />}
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
                  prefix={<LockIcon />}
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
                  {loading ? 'Logging in…' : 'LOGIN'}
                </Button>
              </form>
            </div>
          ) : null}

          {/* SCREEN 2: REGISTER */}
          {!checkingSession && screen === 'register' ? (
            <div key="register" className="auth-step">
              <header className="auth-step-header">
                <h1 className="auth-step-title">Create Account</h1>
                <p className="auth-step-desc">Register to manage your Thennai Rover</p>
              </header>

              <form className="auth-form" onSubmit={handleRegisterSubmit} noValidate>
                <Input
                  label="Full Name"
                  type="text"
                  placeholder="e.g. Muthuvel"
                  autoComplete="name"
                  prefix={<UserIcon />}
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
                  prefix={<MailIcon />}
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
                  prefix={<LockIcon />}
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
                  prefix={<LockIcon />}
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
                  {loading ? 'Creating account…' : 'REGISTER'}
                </Button>
              </form>
            </div>
          ) : null}

          {/* SCREEN 3: FORGOT PASSWORD STEP 1 (EMAIL) */}
          {!checkingSession && screen === 'forgot-email' ? (
            <div key="forgot-email" className="auth-step">
              <header className="auth-step-header">
                <span className="auth-step-badge">Step 1 of 3</span>
                <h1 className="auth-step-title">Reset Password</h1>
                <p className="auth-step-desc">
                  Enter your account email to receive a 6-digit OTP code.
                </p>
              </header>

              <form className="auth-form" onSubmit={handleForgotEmailSubmit} noValidate>
                <Input
                  label="Email"
                  type="email"
                  placeholder="farmer@example.com"
                  autoComplete="email"
                  prefix={<MailIcon />}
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
                  {loading ? 'Sending OTP…' : 'SEND OTP'}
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
              <header className="auth-step-header">
                <span className="auth-step-badge">Step 2 of 3</span>
                <h1 className="auth-step-title">Enter 6-Digit OTP</h1>
                <p className="auth-step-desc">
                  Sent to <strong>{forgotEmail.trim().toLowerCase()}</strong>
                </p>
              </header>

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
                  {loading ? 'Verifying…' : 'VERIFY OTP'}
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
              <header className="auth-step-header">
                <span className="auth-step-badge">Step 3 of 3</span>
                <h1 className="auth-step-title">Set New Password</h1>
                <p className="auth-step-desc">
                  Choose a strong password for your Thennai Rover account.
                </p>
              </header>

              <form className="auth-form" onSubmit={handleResetPasswordSubmit} noValidate>
                <Input
                  label="New Password"
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  prefix={<LockIcon />}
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
                  prefix={<LockIcon />}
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
                  {loading ? 'Saving password…' : 'SET PASSWORD'}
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
              <header className="auth-step-header">
                <span className="auth-step-badge">
                  {mode === 'online' ? 'Signed In' : 'Offline Mode Ready'}
                </span>
                <h1 className="auth-step-title">
                  Welcome{session.user?.name ? `, ${session.user.name}` : ''}
                </h1>
                <p className="auth-step-desc">
                  Your session is saved on this device, so you can open Thennai Rover even
                  without internet.
                </p>
              </header>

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
                OPEN ROVER DASHBOARD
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

        <footer className="auth-outside-footer">
          {!checkingSession && screen === 'login' ? (
            <div className="auth-outside-row">
              <span>New user?</span>
              <button
                type="button"
                className="auth-link-btn auth-link-btn--highlight"
                onClick={() => {
                  setRegErrors({ name: '', email: '', password: '', confirm: '' });
                  switchScreen('register');
                }}
              >
                Register
              </button>
            </div>
          ) : null}

          {!checkingSession && screen === 'register' ? (
            <div className="auth-outside-row">
              <span>Already have an account?</span>
              <button
                type="button"
                className="auth-link-btn auth-link-btn--highlight"
                onClick={() => switchScreen('login')}
              >
                Login
              </button>
            </div>
          ) : null}

          <p className="auth-powered-by">
            Smart farming, even without internet • Powered by Thennai Tech
          </p>
        </footer>
      </div>
    </main>
  );
}
