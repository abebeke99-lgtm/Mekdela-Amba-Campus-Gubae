import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { useTranslation } from '../i18n/TranslationProvider.jsx';

const SystemStatusContext = createContext(null);
const SYSTEM_STATUS_RETRY_DELAY_MS = 30_000;

export function SystemStatusProvider({ children }) {
  const [status, setStatus] = useState({ isOpen: true, closedMessage: '', loading: true, error: '' });
  const retryAfterRef = useRef(0);
  const inFlightRef = useRef(null);
  const refresh = useCallback(async (signal) => {
    if (Date.now() < retryAfterRef.current) return;
    if (inFlightRef.current && !inFlightRef.current.signal?.aborted) {
      return inFlightRef.current.promise;
    }

    const request = { signal, promise: null };
    request.promise = (async () => {
      try {
        const { status: nextStatus } = await api.systemStatus(signal);
        retryAfterRef.current = 0;
        setStatus({ ...nextStatus, loading: false, error: '' });
      } catch (error) {
        if (error?.name !== 'AbortError') {
          retryAfterRef.current = Date.now() + SYSTEM_STATUS_RETRY_DELAY_MS;
          setStatus((current) => ({ ...current, loading: false, error: 'Server offline' }));
        }
      } finally {
        if (inFlightRef.current === request) inFlightRef.current = null;
      }
    })();
    inFlightRef.current = request;
    return request.promise;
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
    {status.error ? t('Server offline') : (status.closedMessage || t('The system is currently closed.'))}
  </div>;
}
