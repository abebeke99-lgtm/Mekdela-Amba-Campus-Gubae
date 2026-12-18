import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { translateText, useTranslation } from '../i18n/TranslationProvider.jsx';

export default function PasswordField({
  name,
  label,
  shown: shownProp,
  onToggle,
  autoComplete,
  language,
  id,
  className = '',
  toggleClassName = '',
  ...inputProps
}) {
  const { t } = useTranslation();
  const generatedId = useId();
  const [internalShown, setInternalShown] = useState(false);
  const shown = typeof shownProp === 'boolean' ? shownProp : internalShown;
  const inputId = id || (name ? `password-${name}` : `password-${generatedId}`);
  const translate = (value) => language ? translateText(value, language) : t(value);
  const toggleLabel = translate(shown ? 'Hide password' : 'Show password');

  function toggleVisibility() {
    if (onToggle) onToggle();
    else setInternalShown((current) => !current);
  }

  return (
    <span className={`password-field ${className}`.trim()}>
      <input
        {...inputProps}
        id={inputId}
        name={name}
        type={shown ? 'text' : 'password'}
        aria-label={label ? translate(label) : undefined}
        autoComplete={autoComplete}
      />
      <button
        className={`password-visibility ${toggleClassName}`.trim()}
        type="button"
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-controls={inputId}
        aria-pressed={shown}
        onClick={toggleVisibility}
      >
        {shown ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </span>
  );
}