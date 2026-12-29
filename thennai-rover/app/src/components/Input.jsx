import { useId } from 'react';
import '../styles/components.css';

export default function Input({
  id,
  label,
  hint = '',
  error = '',
  prefix = null,
  rightSlot = null,
  required = false,
  disabled = false,
  className = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  const controlClasses = [
    'ui-field__control',
    error ? 'ui-field__control--error' : '',
    disabled ? 'ui-field__control--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`ui-field ${className}`.trim()}>
      {label ? (
        <label className="ui-field__label" htmlFor={inputId}>
          <span>{label}</span>
          {required ? (
            <span className="ui-field__required" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}

      <div className={controlClasses}>
        {prefix ? <span className="ui-field__prefix">{prefix}</span> : null}
        <input
          id={inputId}
          className="ui-field__input"
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          {...props}
        />
        {rightSlot ? <span className="ui-field__right">{rightSlot}</span> : null}
      </div>

      {error ? (
        <p id={errorId} className="ui-field__error" role="alert">
          {error}
        </p>
      ) : null}

      {hint ? (
        <p id={hintId} className="ui-field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
