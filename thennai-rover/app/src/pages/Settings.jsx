import AppHeader from '../components/AppHeader.jsx';
import Button from '../components/Button.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import '../styles/connectivity.css';

const MODE_OPTIONS = [
  {
    value: 'auto',
    title: 'Auto (default)',
    subtitle: 'Switches automatically using real internet latency and signal checks.',
  },
  {
    value: 'offline',
    title: 'Always offline (saves data)',
    subtitle: 'Uses local device storage only and saves actions in the sync queue.',
  },
  {
    value: 'online',
    title: 'Force online',
    subtitle: 'Keeps cloud actions enabled even when the connection is weak.',
  },
];

export default function Settings() {
  const {
    status,
    latencyMs,
    connectionType,
    mode,
    manualOverride,
    isOnlineMode,
    pendingSyncCount,
    isSyncing,
    setManualOverride,
    refreshNow,
    syncNow,
  } = useConnectivity();

  return (
    <div className="app-shell">
      <AppHeader />

      <main className="app-main">
        <section className="field-card">
          <h1 className="field-card__title">Connection Mode</h1>
          <p className="field-card__desc">
            Choose how Thennai Rover decides between online sync and offline phone storage.
            Drive and STOP always work offline.
          </p>

          <div role="radiogroup" aria-label="Connection mode selector" className="log-list">
            {MODE_OPTIONS.map((opt) => {
              const selected = manualOverride === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`mode-option ${selected ? 'mode-option--active' : ''}`}
                  onClick={() => setManualOverride(opt.value)}
                >
                  <span>
                    <span className="mode-option__title">{opt.title}</span>
                    <span className="mode-option__sub">{opt.subtitle}</span>
                  </span>
                  {selected ? <span className="mode-option__pill">Selected</span> : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="field-card">
          <h2 className="field-card__title">Signal &amp; Sync Status</h2>

          <div className="log-list">
            <div className="log-row">
              <span className="log-row__meta">Detected Quality</span>
              <span className="log-row__title">{status.toUpperCase()}</span>
            </div>
            <div className="log-row">
              <span className="log-row__meta">Active App Mode</span>
              <span className="log-row__title">{mode.toUpperCase()}</span>
            </div>
            <div className="log-row">
              <span className="log-row__meta">Network Type</span>
              <span className="log-row__title">{connectionType}</span>
            </div>
            <div className="log-row">
              <span className="log-row__meta">Round-Trip Latency</span>
              <span className="log-row__title">
                {latencyMs !== null ? `${latencyMs} ms` : 'Unavailable'}
              </span>
            </div>
            <div className="log-row">
              <span className="log-row__meta">Pending Sync Queue</span>
              <span className="log-row__title">{pendingSyncCount} item(s)</span>
            </div>
          </div>

          {!isOnlineMode ? (
            <p className="field-notice" role="status">
              Weak or no internet. Working offline.
            </p>
          ) : null}

          <div className="field-grid-2">
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => void refreshNow()}
            >
              Check signal now
            </Button>

            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={isSyncing}
              disabled={!isOnlineMode || pendingSyncCount === 0}
              onClick={() => void syncNow()}
            >
              {isSyncing ? 'Syncing…' : `Sync now (${pendingSyncCount})`}
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
