import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTranslation } from '../i18n/TranslationProvider.jsx';
import './preference-controls.css';

export default function PreferenceControls({ className = '' }) {
  const { language, setLanguage, theme, setTheme, t } = useTranslation();
  const nextLanguage = language === 'en' ? 'am' : 'en';
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  const ThemeIcon = theme === 'light' ? Moon : Sun;

  return (
    <div className={`preference-controls ${className}`.trim()}>
      <button
        className="language-switch"
        type="button"
        aria-label={t(nextLanguage === 'am' ? 'Switch language to Amharic' : 'Switch language to English')}
        title={t(nextLanguage === 'am' ? 'Switch language to Amharic' : 'Switch language to English')}
        onClick={() => setLanguage(nextLanguage)}
      >
        <span className={language === 'en' ? 'selected' : ''}>EN</span>
        <span aria-hidden="true">/</span>
        <span className={language === 'am' ? 'selected' : ''}>አማ</span>
      </button>
      <button
        className="theme-switch"
        type="button"
        aria-label={t(nextTheme === 'dark' ? 'Switch to dark theme' : 'Switch to light theme')}
        title={t(nextTheme === 'dark' ? 'Switch to dark theme' : 'Switch to light theme')}
        onClick={() => setTheme(nextTheme)}
      >
        <ThemeIcon size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
