import { useConnectivity } from '../context/ConnectivityContext.jsx';
import '../styles/connectivity.css';

export default function ConnectionBadge() {
  const {
    status,
    latencyMs,
    mode,
    manualOverride,
    pendingSyncCount,
    isSyncing,
  } = useConnectivity();

  let badgeVariant = 'offline';
  let label = 'Offline';

  if (manualOverride === 'offline') {
    badgeVariant = 'offline';
    label = 'Offline (Manual)';
  } else if (manualOverride === 'online') {
    badgeVariant = status === 'weak' ? 'weak' : 'good';
    label =
      latencyMs !== null && status === 'good'
        ? `Online · ${latencyMs} ms`
        : 'Online (Forced)';
  } else if (mode === 'online' && status === 'good') {
    badgeVariant = 'good';
    label = latencyMs !== null ? `Online · ${latencyMs} ms` : 'Online';
  } else if (status === 'weak') {
    badgeVariant = 'weak';
    label = latencyMs !== null ? `Weak signal · ${latencyMs} ms` : 'Weak signal';
  } else {
    badgeVariant = 'offline';
    label = 'Offline';
  }

  return (
    <div className="conn-status-row" aria-live="polite">
      <span className={`conn-badge conn-badge--${badgeVariant}`}>
        <span className="conn-badge__dot" aria-hidden="true" />
        <span>{label}</span>
      </span>

      {pendingSyncCount > 0 ? (
        <span className="pending-sync-chip">
          {isSyncing
            ? `Syncing (${pendingSyncCount})…`
            : `Pending sync: ${pendingSyncCount}`}
        </span>
      ) : null}
    </div>
  );
}
