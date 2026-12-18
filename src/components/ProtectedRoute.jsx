import React, { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useTranslation } from '../i18n/TranslationProvider.jsx';

function dashboardPath(role) {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'student') return '/student/dashboard';
  return '/login';
}

export default function ProtectedRoute({ role, children }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'checking', error: '' });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState({ status: 'checking', error: '' });
    api.currentUser(controller.signal)
      .then(({ user }) => {
        if (!active) return;
        if (!user) {
          setState({ status: 'redirecting', error: '' });
          window.location.replace('/login');
        } else if (user.role !== role) {
          setState({ status: 'redirecting', error: '' });
          window.location.replace(dashboardPath(user.role));
        } else {
          setState({ status: 'authorized', error: '' });
        }
      })
      .catch((error) => {
        if (!active || error.name === 'AbortError') return;
        if (error.status === 401) {
          setState({ status: 'redirecting', error: '' });
          window.location.replace('/login');
        } else {
          setState({
            status: 'error',
            error: error.status === 0 || [502, 503, 504].includes(error.status)
              ? 'Server is starting, please wait a moment...'
              : error.message || 'Unable to verify your current session.',
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, role]);

  if (state.status === 'authorized') return children;
  if (state.status === 'error') {
    return (
      <main className="loading-screen" role="alert">
        <p>{t(state.error)}</p>
        <button className="secondary-button" type="button" onClick={() => setAttempt((value) => value + 1)}>
          {t('Retry')}
        </button>
      </main>
    );
  }
  return <main className="loading-screen"><span className="loader" />{t('Checking your session')}</main>;
}
