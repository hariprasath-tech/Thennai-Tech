import { useState } from 'react';
import Button from '../components/Button.jsx';
import Input from '../components/Input.jsx';
import logoIcon from '../assets/icon/thennai-rover-icon.svg';
import '../styles/login.css';

const STORAGE_USER_KEY = 'thennai_demo_user';
const STORAGE_LANG_KEY = 'thennai_lang';

const COPY = {
  en: {
    brandOrg: 'by Thennai Tech',
    langGroupLabel: 'Language selection',
    demoBadge: 'DEMO LOGIN • SAVED ON DEVICE',
    title: 'Farmer Login',
    subtitle: 'Local demo sign-in only. Stored on this phone — no internet needed.',
    nameLabel: 'Farmer Name',
    namePlaceholder: 'e.g. Muthuvel',
    farmLabel: 'Coconut Farm Name (Optional)',
    farmPlaceholder: 'e.g. Pollachi Grove',
    pinLabel: '4-Digit Demo PIN',
    pinPlaceholder: '1234',
    pinHint: 'Demo PIN: 1234 (any 4 digits work in local demo)',
    showPin: 'Show',
    hidePin: 'Hide',
    signInBtn: 'Sign In (Demo)',
    dividerOr: 'OR',
    quickDemoBtn: 'One-Tap Demo Login (Muthuvel)',
    demoNotice:
      'Demo notice: No server or password check is used. Your demo profile stays offline in this device storage.',
    errNameRequired: 'Please enter the farmer name.',
    errPinInvalid: 'Please enter a 4-digit PIN (example: 1234).',
    defaultFarm: 'Demo Coconut Farm',
    quickDemoName: 'Muthuvel',
    quickDemoFarm: 'Pollachi Coconut Grove',
    activeBadge: 'LOCAL DEMO ACTIVE',
    welcomeTitle: (name) => `Welcome, ${name}`,
    welcomeSubtitle: 'Signed in using local demo mode on this device.',
    summaryFarmer: 'Farmer',
    summaryFarm: 'Farm',
    summaryMode: 'Mode',
    summaryModeValue: 'Local Demo (On Device)',
    signOutBtn: 'Sign Out / Switch Farmer',
  },
  ta: {
    brandOrg: 'தென்னை டெக் வழங்கும்',
    langGroupLabel: 'மொழி தேர்வு',
    demoBadge: 'டெமோ உள்நுழைவு • சாதனத்தில் சேமிப்பு',
    title: 'விவசாயி உள்நுழைவு',
    subtitle:
      'இது உள்ளூர் டெமோ உள்நுழைவு மட்டுமே. இந்த போனில் சேமிக்கப்படும் — இணையம் தேவையில்லை.',
    nameLabel: 'விவசாயி பெயர்',
    namePlaceholder: 'எ.கா. முத்துவேல்',
    farmLabel: 'தென்னந்தோப்பு பெயர் (விருப்பம்)',
    farmPlaceholder: 'எ.கா. பொள்ளாச்சி தோப்பு',
    pinLabel: '4 இலக்க டெமோ பின் (PIN)',
    pinPlaceholder: '1234',
    pinHint: 'டெமோ பின்: 1234 (டெமோவில் எந்த 4 இலக்கமும் ஏற்கப்படும்)',
    showPin: 'காட்டு',
    hidePin: 'மறை',
    signInBtn: 'உள்நுழையவும் (டெமோ)',
    dividerOr: 'அல்லது',
    quickDemoBtn: 'ஒரே தட்டில் டெமோ உள்நுழைவு (முத்துவேல்)',
    demoNotice:
      'டெமோ தகவல்: இணையம் அல்லது சர்வர் இணைப்பு இல்லை. உங்கள் டெமோ விவரம் இந்த சாதனத்தில் மட்டுமே சேமிக்கப்படும்.',
    errNameRequired: 'தயவுசெய்து விவசாயி பெயரை உள்ளிடவும்.',
    errPinInvalid: '4 இலக்க பின் எண்ணை உள்ளிடவும் (எ.கா. 1234).',
    defaultFarm: 'டெமோ தென்னந்தோப்பு',
    quickDemoName: 'முத்துவேல்',
    quickDemoFarm: 'பொள்ளாச்சி தென்னந்தோப்பு',
    activeBadge: 'உள்ளூர் டெமோ செயலில் உள்ளது',
    welcomeTitle: (name) => `வணக்கம், ${name}`,
    welcomeSubtitle: 'இந்த சாதனத்தில் உள்ளூர் டெமோ முறையில் உள்நுழைந்துள்ளீர்கள்.',
    summaryFarmer: 'விவசாயி',
    summaryFarm: 'தோப்பு',
    summaryMode: 'முறை',
    summaryModeValue: 'உள்ளூர் டெமோ (சாதனத்தில்)',
    signOutBtn: 'வெளியேறு / விவசாயி மாற்று',
  },
};

function readStoredLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_LANG_KEY);
    return saved === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en';
  }
}

function readStoredUser() {
  try {
    const raw = window.localStorage.getItem(STORAGE_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.name === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredUser(user) {
  try {
    window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota/availability errors in restricted contexts
  }
}

function clearStoredUser() {
  try {
    window.localStorage.removeItem(STORAGE_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

export default function Login() {
  const [lang, setLang] = useState(readStoredLang);
  const [savedUser, setSavedUser] = useState(readStoredUser);
  const [farmerName, setFarmerName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errors, setErrors] = useState({ name: '', pin: '' });

  const t = COPY[lang];

  const handleLanguageChange = (nextLang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
    setErrors({ name: '', pin: '' });
  };

  const handlePinChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 4);
    setPin(digitsOnly);
    if (errors.pin) {
      setErrors((prev) => ({ ...prev, pin: '' }));
    }
  };

  const completeDemoLogin = (name, farm) => {
    const session = {
      name: name.trim(),
      farm: farm.trim() || t.defaultFarm,
      isDemo: true,
      storage: 'device',
      language: lang,
      signedInAt: new Date().toISOString(),
    };
    saveStoredUser(session);
    setSavedUser(session);
    setErrors({ name: '', pin: '' });
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmedName = farmerName.trim();
    const nextErrors = {
      name: trimmedName ? '' : t.errNameRequired,
      pin: /^\d{4}$/.test(pin) ? '' : t.errPinInvalid,
    };

    if (nextErrors.name || nextErrors.pin) {
      setErrors(nextErrors);
      return;
    }

    completeDemoLogin(trimmedName, farmName);
  };

  const handleQuickDemo = () => {
    completeDemoLogin(t.quickDemoName, t.quickDemoFarm);
  };

  const handleSignOut = () => {
    clearStoredUser();
    setSavedUser(null);
    setPin('');
  };

  return (
    <main className="login-page" lang={lang}>
      <div className="login-shell">
        <header className="login-topbar">
          <div className="login-brand">
            <img
              className="login-brand__icon"
              src={logoIcon}
              alt="Thennai Rover"
            />
            <div className="login-brand__text">
              <span className="login-brand__name">Thennai Rover</span>
              <span className="login-brand__org">{t.brandOrg}</span>
            </div>
          </div>

          <div
            className="lang-toggle"
            role="group"
            aria-label={t.langGroupLabel}
          >
            <button
              type="button"
              className={`lang-toggle__btn ${
                lang === 'en' ? 'lang-toggle__btn--active' : ''
              }`}
              aria-pressed={lang === 'en'}
              onClick={() => handleLanguageChange('en')}
            >
              English
            </button>
            <button
              type="button"
              className={`lang-toggle__btn ${
                lang === 'ta' ? 'lang-toggle__btn--active' : ''
              }`}
              aria-pressed={lang === 'ta'}
              onClick={() => handleLanguageChange('ta')}
            >
              தமிழ்
            </button>
          </div>
        </header>

        <section className="login-card" aria-live="polite">
          <span className="demo-pill">
            <span className="demo-pill__dot" aria-hidden="true" />
            {savedUser ? t.activeBadge : t.demoBadge}
          </span>

          {savedUser ? (
            <>
              <div className="login-header">
                <h1 className="login-title">{t.welcomeTitle(savedUser.name)}</h1>
                <p className="login-subtitle">{t.welcomeSubtitle}</p>
              </div>

              <div className="demo-summary">
                <div className="demo-summary__row">
                  <span className="demo-summary__label">{t.summaryFarmer}</span>
                  <span className="demo-summary__value">{savedUser.name}</span>
                </div>
                <div className="demo-summary__row">
                  <span className="demo-summary__label">{t.summaryFarm}</span>
                  <span className="demo-summary__value">{savedUser.farm}</span>
                </div>
                <div className="demo-summary__row">
                  <span className="demo-summary__label">{t.summaryMode}</span>
                  <span className="demo-summary__value">{t.summaryModeValue}</span>
                </div>
              </div>

              <Button
                variant="secondary"
                size="lg"
                fullWidth
                onClick={handleSignOut}
              >
                {t.signOutBtn}
              </Button>
            </>
          ) : (
            <>
              <div className="login-header">
                <h1 className="login-title">{t.title}</h1>
                <p className="login-subtitle">{t.subtitle}</p>
              </div>

              <form className="login-form" onSubmit={handleSubmit} noValidate>
                <Input
                  label={t.nameLabel}
                  placeholder={t.namePlaceholder}
                  value={farmerName}
                  onChange={(e) => {
                    setFarmerName(e.target.value);
                    if (errors.name) {
                      setErrors((prev) => ({ ...prev, name: '' }));
                    }
                  }}
                  error={errors.name}
                  autoComplete="name"
                  required
                />

                <Input
                  label={t.farmLabel}
                  placeholder={t.farmPlaceholder}
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  autoComplete="organization"
                />

                <Input
                  label={t.pinLabel}
                  placeholder={t.pinPlaceholder}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={handlePinChange}
                  error={errors.pin}
                  hint={t.pinHint}
                  autoComplete="off"
                  required
                  rightSlot={
                    <button
                      type="button"
                      className="pin-toggle-btn"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-pressed={showPin}
                    >
                      {showPin ? t.hidePin : t.showPin}
                    </button>
                  }
                />

                <Button type="submit" variant="primary" size="lg" fullWidth>
                  {t.signInBtn}
                </Button>
              </form>

              <div className="login-divider" aria-hidden="true">
                <span>{t.dividerOr}</span>
              </div>

              <Button
                type="button"
                variant="accent"
                size="lg"
                fullWidth
                onClick={handleQuickDemo}
              >
                {t.quickDemoBtn}
              </Button>

              <p className="login-demo-note">{t.demoNotice}</p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
