import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en.json';
import am from './locales/am.json';

const LANGUAGE_KEY = 'mekdela-language';
const THEME_KEY = 'mekdela-theme';
const translations = { en, am };
const TranslationContext = createContext(null);

function storedLanguage() {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY) === 'am' ? 'am' : 'en';
  } catch {
    return 'en';
  }
}

function storedTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function getCurrentLanguage() {
  return storedLanguage();
}

export function translateText(value, language = storedLanguage()) {
  if (typeof value !== 'string') return value;
  return translations[language]?.[value] || value;
}

export function TranslationProvider({ children }) {
  const [language, setLanguage] = useState(storedLanguage);
  const [theme, setTheme] = useState(storedTheme);

  useEffect(() => {
    try {
      window.localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // The selected language remains active for this page even if storage is unavailable.
    }
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The selected theme remains active for this page even if storage is unavailable.
    }
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const t = useCallback((key, values) => {
    let result = translateText(key, language);
    if (values) {
      for (const [name, value] of Object.entries(values)) {
        result = result.replaceAll(`{${name}}`, String(value));
      }
    }
    return result;
  }, [language]);

  const contextValue = useMemo(() => ({ language, setLanguage, theme, setTheme, t }), [language, setLanguage, theme, setTheme, t]);
  return <TranslationContext.Provider value={contextValue}>{children}</TranslationContext.Provider>;
}

export function useTranslation() {
  const context = useContext(TranslationContext);
  if (!context) throw new Error('useTranslation must be used within TranslationProvider.');
  return context;
}
