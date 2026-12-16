import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import { useTranslation } from '../i18n/TranslationProvider.jsx';

const SystemStatusContext = createContext(null);

export function SystemStatusProvider({ children }) {
  const [status, setStatus] = useState({ isOpen: true, closedMessage: '', loading: true, error: '' });
  const refresh = useCallback(async (signal) => {
    try {
      const { status: nextStatus } = await api.systemStatus(signal);
      setStatus({ ...nextStatus, loading: false, error: '' });
    } catch (error) {
      if (error?.name !== 'AbortError') {
        setStatus((current) => ({ ...current, loading: false, error: error?.message || 'Unable to load system status.' }));
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    const refreshOnFocus = () => refresh();
    window.addEventListener('focus', refreshOnFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [refresh]);

  const updateStatus = useCallback((nextStatus) => {
    setStatus((current) => ({ ...current, ...nextStatus, loading: false, error: '' }));
  }, []);
  const value = useMemo(() => ({ status, refresh, updateStatus }), [status, refresh, updateStatus]);
  return <SystemStatusContext.Provider value={value}>{children}</SystemStatusContext.Provider>;
}

export function useSystemStatus() {
  const context = useContext(SystemStatusContext);
  if (!context) throw new Error('useSystemStatus must be used within SystemStatusProvider.');
  return context;
}

export function SystemStatusBanner() {
  const { status } = useSystemStatus();
  const { t } = useTranslation();
  if (status.loading || (!status.error && status.isOpen)) return null;
  return <div className={`system-status-banner${status.error ? ' error' : ''}`} role="status">
    {status.error ? t('System status is unavailable right now.') : (status.closedMessage || t('The system is currently closed.'))}
  </div>;
}
