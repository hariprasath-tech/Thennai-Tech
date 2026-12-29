/**
 * Compact status pill/card for controller telemetry (Battery, BLE, Work Timer).
 * Always renders clear icon + text label + value (never color alone).
 */
export default function StatusCard({
  label,
  value,
  tone = 'neutral', // neutral | good | warn | danger
  icon = null,
  action = null,
}) {
  return (
    <div className={`drive-status-card drive-status-card--${tone}`}>
      {icon ? (
        <span className="drive-status-card__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="drive-status-card__body">
        <span className="drive-status-card__label">{label}</span>
        <span className="drive-status-card__value">{value}</span>
      </div>
      {action ? <div className="drive-status-card__action">{action}</div> : null}
    </div>
  );
}
