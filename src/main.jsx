import React, { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { GraduationCap } from 'lucide-react';
import App from './App.jsx';
import { TranslationProvider, useTranslation } from './i18n/TranslationProvider.jsx';
import { SystemStatusBanner, SystemStatusProvider } from './system/SystemStatusProvider.jsx';
import './styles.css';

const AdminDashboard = lazy(() => import('./AdminDashboard.jsx'));
const PublicSite = lazy(() => import('./PublicSite.jsx'));
const LoginPage = lazy(() => import('./AccountPages.jsx').then((module) => ({ default: module.LoginPage })));
const RegistrationPage = lazy(() => import('./AccountPages.jsx').then((module) => ({ default: module.RegistrationPage })));
const route = window.location.pathname.replace(/\/+$/, '') || '/';
const legacyContactMessagesRoute = route === '/admin/contact-messages';
const legacyRegistrationRoute = ['/admin/register', '/admin/student-registration', '/student/register', '/student/registration'].includes(route)
  || (route === '/admin' && window.location.hash === '#admin-student-registration');
const legacyLoginRoute = ['/admin/login', '/student', '/student/login'].includes(route);
const RootView = legacyContactMessagesRoute
  ? () => <RedirectRoute to="/admin/dashboard" />
  : route === '/admin/dashboard'
    ? AdminDashboard
    : route === '/student/dashboard'
      ? App
      : ['/login'].includes(route)
        ? LoginPage
        : ['/register'].includes(route)
          ? RegistrationPage
          : legacyRegistrationRoute
            ? () => <RedirectRoute to="/register" />
            : legacyLoginRoute
              ? () => <RedirectRoute to="/login" />
              : route === '/admin'
                ? () => <RedirectRoute to="/admin/dashboard" />
                : ['/', '/about', '/contact', '/departments'].includes(route)
                  ? PublicSite
                  : NotFound;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TranslationProvider>
      <SystemStatusProvider>
        <SystemStatusBanner />
        <Suspense fallback={<LoadingScreen />}>
          <RootView />
        </Suspense>
      </SystemStatusProvider>
    </TranslationProvider>
  </React.StrictMode>,
);

function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="not-found-screen">
      <GraduationCap size={38} />
      <h1>{t('Page not found')}</h1>
      <p>{t('This page is not part of the Mekdela Amba Campus Gubae registration system.')}</p>
      <a href="/">{t('Return to homepage')}</a>
    </main>
  );
}

function RedirectRoute({ to }) {
  const { t } = useTranslation();
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <main className="loading-screen"><span className="loader" />{t('Redirecting')}</main>;
}

function LoadingScreen() {
  const { t } = useTranslation();
  return <main className="loading-screen"><span className="loader" />{t('Loading university website')}</main>;
}