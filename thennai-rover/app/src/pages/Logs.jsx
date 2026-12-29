import { useEffect, useState } from 'react';
import AppHeader from '../components/AppHeader.jsx';
import Button from '../components/Button.jsx';
import Input from '../components/Input.jsx';
import { useConnectivity } from '../context/ConnectivityContext.jsx';
import { getWorkLogs, saveWorkLog } from '../services/database.js';
import '../styles/connectivity.css';

export default function Logs() {
  const { enqueueSync, pendingSyncCount } = useConnectivity();
  const [hours, setHours] = useState('1.5');
  const [notes, setNotes] = useState('');
  const [logs, setLogs] = useState([]);

  const refreshLogs = () => {
    void getWorkLogs().then(setLogs);
  };

  useEffect(() => {
    refreshLogs();
  }, [pendingSyncCount]);

  const handleSaveLog = async (event) => {
    event.preventDefault();
    const numericHours = Number(hours);
    if (!numericHours || numericHours <= 0) return;

    const entry = await saveWorkLog({
      hours: numericHours,
      notes: notes.trim() || 'Coconut grove weeding',
      batteryPct: 84,
    });
    setLogs((prev) => [entry, ...prev]);
    setNotes('');
    await enqueueSync('work_log', {
      localLogId: entry.id,
      hours: entry.hours,
      notes: entry.notes,
      batteryPct: entry.batteryPct,
      createdAt: entry.createdAt,
    });
  };

  return (
    <div className="app-shell">
      <AppHeader />

      <main className="app-main">
        <section className="field-card">
          <h1 className="field-card__title">Work-Hour &amp; Battery Logs</h1>
          <p className="field-card__desc">
            Always works offline. Entries are saved on this phone and queued automatically
            until good internet returns.
          </p>

          <form onSubmit={handleSaveLog} className="log-list">
            <Input
              label="Work Hours"
              type="number"
              step="0.5"
              min="0.5"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              required
            />
            <Input
              label="Field Note"
              placeholder="e.g. North coconut block"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Button type="submit" variant="primary" size="lg" fullWidth>
              Save Work Log (Offline Ready)
            </Button>
          </form>
        </section>

        <section className="field-card">
          <h2 className="field-card__title">Saved Logs on Phone</h2>
          {logs.length === 0 ? (
            <p className="field-card__desc">No work logs recorded yet.</p>
          ) : (
            <div className="log-list">
              {logs.map((entry) => (
                <div key={entry.id} className="log-row">
                  <div>
                    <p className="log-row__title">
                      {entry.hours} hrs — {entry.notes}
                    </p>
                    <p className="log-row__meta">
                      {new Date(entry.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="log-row__meta">
                    {entry.synced ? 'Synced' : 'Queued'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
