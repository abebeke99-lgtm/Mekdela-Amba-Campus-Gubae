import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { useTranslation } from '../i18n/TranslationProvider.jsx';

const SystemStatusContext = createContext(null);
const FOCUS_REFRESH_COOLDOWN_MS = 30_000;

export function SystemStatusProvider({ children }) {
  const [status, setStatus] = useState({ isOpen: true, closedMessage: '', loading: true, error: '' });
  const inFlightRef = useRef(null);
  const lastRequestAtRef = useRef(0);
  const refresh = useCallback(async (signal) => {
    if (inFlightRef.current && !inFlightRef.current.signal?.aborted) {
      return inFlightRef.current.promise;
    }

    lastRequestAtRef.current = Date.now();
    const request = { signal, promise: null };
    setStatus((current) => ({ ...current, loading: true }));
    request.promise = (async () => {
      try {
        const { systemStatus: nextStatus } = await api.systemStatus(signal);
        setStatus({ ...nextStatus, loading: false, error: '' });
      } catch (error) {
        if (error?.name !== 'AbortError') {
          setStatus((current) => ({
            ...current,
            loading: false,
            error: error.status === 0 || [502, 503, 504].includes(error.status)
              ? error.message || 'Server is starting, please wait a moment...'
              : 'System status is unavailable right now.',
          }));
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
    const refreshOnFocus = () => {
      if (Date.now() - lastRequestAtRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      refresh();
    };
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
  const { status, refresh } = useSystemStatus();
  const { t } = useTranslation();
  if (!status.error && (status.loading || status.isOpen)) return null;
  return <div className={`system-status-banner${status.error ? ' error' : ''}`} role="status">
    <span>{status.error ? t(status.error) : (status.closedMessage || t('The system is currently closed.'))}</span>
    {status.error && <button type="button" onClick={() => refresh()} disabled={status.loading}>
      {t(status.loading ? 'Retrying…' : 'Retry')}
    </button>}
  </div>;
}
