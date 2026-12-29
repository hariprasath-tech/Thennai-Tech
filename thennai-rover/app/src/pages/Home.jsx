import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader.jsx';
import Button from '../components/Button.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import '../styles/connectivity.css';

export default function Home() {
  const navigate = useNavigate();
  const { isOnlineMode, pendingSyncCount } = useConnectivity();

  return (
    <div className="app-shell">
      <AppHeader />

      <main className="app-main">
        <section className="field-card">
          <h1 className="field-card__title">Farmer Dashboard</h1>
          <p className="field-card__desc">
            {isOnlineMode
              ? 'Good internet detected. Cloud sync and Assistant are active.'
              : 'Working offline using phone storage. Rover Drive, STOP, cutter, battery, and work logs stay ready.'}
          </p>

          <div className="log-list">
            <div className="log-row">
              <span className="log-row__meta">Rover Battery</span>
              <span className="log-row__title">84% (Offline Ready)</span>
            </div>
            <div className="log-row">
              <span className="log-row__meta">Queued Items</span>
              <span className="log-row__title">{pendingSyncCount}</span>
            </div>
          </div>

          <div className="field-grid-2">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate('/drive')}
            >
              Drive &amp; Cutter
            </Button>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => navigate('/logs')}
            >
              Work-Hour Logs
            </Button>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => navigate('/assistant')}
            >
              Cloud Assistant
            </Button>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => navigate('/settings')}
            >
              Connection Settings
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
