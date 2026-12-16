import React from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordField({ name, label, shown, onToggle, autoComplete, id, ...inputProps }) {
  const inputId = id || `password-${name}`;

  return (
    <span className="password-field">
      <input
        {...inputProps}
        id={inputId}
        name={name}
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
      />
      <button
        className="password-visibility"
        type="button"
        aria-label={`${shown ? 'Hide' : 'Show'} ${label}`}
        aria-controls={inputId}
        aria-pressed={shown}
        onClick={onToggle}
      >
        {shown ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </span>
  );
}