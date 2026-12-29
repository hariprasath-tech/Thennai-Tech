import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import splashFarmBg from '../assets/coconut-login-bg.webp';
import '../styles/splash.css';

const SPLASH_DURATION_MS = 3000;
const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function Splash() {
  const navigate = useNavigate();
  const [progress, setProgress] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return 100;
    }
    return 0;
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = null;
    if (!prefersReduced) {
      const startedAt = performance.now();
      const tick = (now) => {
        const elapsed = now - startedAt;
        const pct = Math.min(100, Math.round((elapsed / (SPLASH_DURATION_MS - 120)) * 100));
        setProgress(pct);
        if (elapsed < SPLASH_DURATION_MS - 120) {
          rafId = window.requestAnimationFrame(tick);
        }
      };
      rafId = window.requestAnimationFrame(tick);
    }

    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, SPLASH_DURATION_MS);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.clearTimeout(timer);
    };
  }, [navigate]);

  const strokeDashoffset =
    RING_CIRCUMFERENCE - (progress / 100) * RING_CIRCUMFERENCE;

  return (
    <main className="splash-screen" aria-label="Thennai Rover loading screen">
      {/* Full-bleed aerial coconut farm background */}
      <div className="splash-bg-decor" aria-hidden="true">
        <img className="splash-bg-img" src={splashFarmBg} alt="" />
        <div className="splash-bg-scrim" />
      </div>

      <div className="splash-spacer" aria-hidden="true" />

      <section className="splash-center">
        {/* Standalone transparent logo emblem (swaying palm + rolling rover) */}
        <div className="splash-logo-only">
          <svg
            className="splash-svg"
            viewBox="0 0 240 200"
            role="img"
            aria-label="Thennai Rover logo showing a coconut palm and a small tracked rover"
          >
            {/* Soft morning glow behind palm crown */}
            <circle cx="164" cy="58" r="24" fill="#E0A100" opacity="0.22" />
            <circle cx="164" cy="58" r="15" fill="#E0A100" />

            {/* Horizon ground line */}
            <path
              d="M 18 162 L 154 162 Q 190 162 222 158"
              fill="none"
              stroke="rgba(244, 247, 242, 0.78)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />

            {/* Swaying coconut palm */}
            <g className="palm-group">
              <path
                d="M 150 161 C 152 132, 156 102, 145 73 L 153 72 C 165 102, 163 132, 162 161 Z"
                fill="#F4F7F2"
              />
              <path
                d="M 152 146 Q 157 144 161 146 M 153 131 Q 158 129 161 131 M 153 116 Q 157 114 160 116 M 151 101 Q 155 99 158 101 M 148 86 Q 152 84 155 86"
                fill="none"
                stroke="#0B3D1E"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />

              {/* Coconuts */}
              <circle
                cx="143"
                cy="76"
                r="5.2"
                fill="#E0A100"
                stroke="#06210F"
                strokeWidth="1.4"
              />
              <circle
                cx="154"
                cy="77"
                r="5.2"
                fill="#E0A100"
                stroke="#06210F"
                strokeWidth="1.4"
              />
              <circle
                cx="148"
                cy="82"
                r="5.2"
                fill="#E0A100"
                stroke="#06210F"
                strokeWidth="1.4"
              />

              {/* Palm fronds */}
              <path
                d="M 149 71 C 132 54, 108 52, 92 64 C 109 61, 129 63, 147 73 Z"
                fill="#A3E635"
              />
              <path
                d="M 149 72 C 127 65, 106 72, 96 89 C 112 79, 129 74, 148 74 Z"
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
              <path
                d="M 150 73 C 172 67, 192 75, 202 91 C 186 81, 169 76, 151 75 Z"
                fill="#A3E635"
              />
            </g>

            {/* Rolling tracked rover */}
            <g className="rover-group">
              <line
                x1="50"
                y1="121"
                x2="47"
                y2="107"
                stroke="#F4F7F2"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="47" cy="105" r="2.6" fill="#22D3EE" />

              <rect x="57" y="115" width="8" height="6" rx="2.2" fill="#E0A100" />

              <line
                x1="86"
                y1="121"
                x2="86"
                y2="107"
                stroke="#F4F7F2"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <rect x="78" y="99" width="18" height="10" rx="4" fill="#F4F7F2" />
              <circle cx="91" cy="104" r="2.6" fill="#22D3EE" />

              <path d="M 43 136 L 51 121 L 96 121 L 106 136 Z" fill="#F4F7F2" />
              <path d="M 52 126 L 93 126 L 97 132 L 49 132 Z" fill="#0B3D1E" />
              <rect x="64" y="127.5" width="18" height="3" rx="1.5" fill="#A3E635" />
              <circle cx="103" cy="130" r="2.3" fill="#E0A100" />

              <rect x="36" y="136" width="74" height="24" rx="12" fill="#F4F7F2" />
              <rect x="41" y="140.5" width="64" height="15" rx="7.5" fill="#0B3D1E" />

              <g className="rover-wheel">
                <circle cx="49" cy="148" r="6" fill="#F4F7F2" />
                <line
                  x1="45"
                  y1="148"
                  x2="53"
                  y2="148"
                  stroke="#0B3D1E"
                  strokeWidth="1.2"
                />
                <circle cx="49" cy="148" r="2.3" fill="#E0A100" />
              </g>
              <g className="rover-wheel">
                <circle cx="73" cy="148" r="6" fill="#F4F7F2" />
                <line
                  x1="69"
                  y1="148"
                  x2="77"
                  y2="148"
                  stroke="#0B3D1E"
                  strokeWidth="1.2"
                />
                <circle cx="73" cy="148" r="2.3" fill="#E0A100" />
              </g>
              <g className="rover-wheel">
                <circle cx="97" cy="148" r="6" fill="#F4F7F2" />
                <line
                  x1="93"
                  y1="148"
                  x2="101"
                  y2="148"
                  stroke="#0B3D1E"
                  strokeWidth="1.2"
                />
                <circle cx="97" cy="148" r="2.3" fill="#E0A100" />
              </g>
            </g>
          </svg>
        </div>

        <h1 className="splash-title">
          THENNAI <span className="splash-title__accent">ROVER</span>
        </h1>
        <p className="splash-tagline">Smart farming, even without internet</p>

        {/* Circular percentage ring */}
        <div className="splash-ring-wrap" aria-hidden="true">
          <svg className="splash-ring-svg" viewBox="0 0 96 96">
            <circle
              className="splash-ring-track"
              cx="48"
              cy="48"
              r={RING_RADIUS}
            />
            <circle
              className="splash-ring-progress"
              cx="48"
              cy="48"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <span className="splash-ring-pct">{progress}%</span>
        </div>

        {/* Horizontal gradient loading bar */}
        <div
          className="splash-progress-track"
          role="progressbar"
          aria-label="Loading Thennai Rover"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div className="splash-progress-fill" />
        </div>

        <span className="splash-status">Initializing App…</span>
      </section>

      <footer className="splash-footer">
        <p className="splash-footer__welcome">by Thennai Tech</p>
        <p className="splash-footer__sub">Offline Ready • Powered by Thennai Tech</p>
      </footer>
    </main>
  );
}
