import React, { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { TranslationProvider, useTranslation } from './i18n/TranslationProvider.jsx';
import { BrandingProvider, useBranding } from './BrandingContext.jsx';
import LogoImage from './components/LogoImage.jsx';
import { SystemStatusBanner, SystemStatusProvider } from './system/SystemStatusProvider.jsx';
import { retryImport } from './utils/retryImport.js';
import './styles.css';
import './medium-sizing.css';

const AdminDashboard = lazy(() => retryImport(() => import('./AdminDashboard.jsx')));
const PublicSite = lazy(() => retryImport(() => import('./PublicSite.jsx')));
const LoginPage = lazy(() => retryImport(() => import('./AccountPages.jsx').then((module) => ({ default: module.LoginPage }))));
const RegistrationPage = lazy(() => retryImport(() => import('./AccountPages.jsx').then((module) => ({ default: module.RegistrationPage }))));
const route = window.location.pathname.replace(/\/+$/, '') || '/';
const legacyContactMessagesRoute = route === '/admin/contact-messages';
const legacyAdminRegistrationRoute = ['/admin/register', '/admin/student-registration'].includes(route)
  || (route === '/admin' && window.location.hash === '#admin-student-registration');
const legacyStudentRegistrationRoute = ['/student/register', '/student/registration'].includes(route);
const legacyLoginRoute = ['/admin/login', '/student', '/student/login'].includes(route);
const ProtectedAdminDashboard = () => <ProtectedRoute role="admin"><AdminDashboard /></ProtectedRoute>;
const ProtectedStudentDashboard = () => <ProtectedRoute role="student"><App /></ProtectedRoute>;
const RootView = legacyContactMessagesRoute
  ? () => <RedirectRoute to="/admin/dashboard" />
  : route === '/admin/dashboard'
    ? ProtectedAdminDashboard
    : route === '/student/dashboard'
      ? ProtectedStudentDashboard
      : route === '/login'
        ? LoginPage
        : ['/register'].includes(route)
          ? RegistrationPage
          : legacyAdminRegistrationRoute
            ? () => <ProtectedRoute role="admin"><RedirectRoute to="/register" /></ProtectedRoute>
            : legacyStudentRegistrationRoute
              ? () => <ProtectedRoute role="student"><RedirectRoute to="/register" /></ProtectedRoute>
            : legacyLoginRoute
              ? () => <RedirectRoute to="/login" />
              : route === '/admin'
                ? () => <RedirectRoute to="/admin/dashboard" />
                : route.startsWith('/admin/')
                  ? () => <ProtectedRoute role="admin"><NotFound /></ProtectedRoute>
                  : route.startsWith('/student/')
                    ? () => <ProtectedRoute role="student"><NotFound /></ProtectedRoute>
                : ['/', '/about', '/contact', '/departments'].includes(route)
                  ? PublicSite
                  : NotFound;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TranslationProvider>
      <BrandingProvider>
        <SystemStatusProvider>
          <SystemStatusBanner />
          <RouteErrorBoundary>
            <Suspense fallback={<LoadingScreen />}>
              <RootView />
            </Suspense>
          </RouteErrorBoundary>
        </SystemStatusProvider>
      </BrandingProvider>
    </TranslationProvider>
  </React.StrictMode>,
);

function NotFound() {
  const { t } = useTranslation();
  const { logoSrc } = useBranding();
  return (
    <main className="not-found-screen">
      <LogoImage src={logoSrc} className="not-found-logo" />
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
  const { logoSrc } = useBranding();
  return <main className="loading-screen"><LogoImage src={logoSrc} className="loading-logo" /><span>{t('Loading university website')}</span></main>;
}