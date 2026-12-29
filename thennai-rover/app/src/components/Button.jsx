import '../styles/components.css';

export default function Button({
  children,
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  type = 'button',
  loading = false,
  disabled = false,
  icon = null,
  className = '',
  ...props
}) {
  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    size === 'md' ? 'ui-btn--md' : '',
    fullWidth ? 'ui-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      {...props}
    >
      {icon ? (
        <span className="ui-btn__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </button>
  );
}
