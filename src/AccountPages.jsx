import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
} from 'lucide-react';
import PasswordField from './components/PasswordField.jsx';
import campusStudentsIllustration from './assets/campus-students.svg';
import { api } from './services/api.js';
import { subscribeToDepartmentUpdates } from './services/departmentEvents.js';
import './account-pages.css';

function dashboardPath(role) {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'student') return '/student/dashboard';
  return '';
}

export function LoginPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [identifier, setIdentifier] = useState('');
  const [passwordShown, setPasswordShown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const registered = new URLSearchParams(window.location.search).get('registered') === '1';

  useEffect(() => {
    const controller = new AbortController();
    api.currentUser(controller.signal)
      .then(({ user }) => {
        const path = dashboardPath(user?.role);
        if (path) window.location.replace(path);
        else setCheckingSession(false);
      })
      .catch((requestError) => {
        if (requestError?.name === 'AbortError') return;
        if (requestError?.status !== 401) {
          setError(requestError.message || 'Unable to verify your current session.');
        }
        setCheckingSession(false);
      });
    return () => controller.abort();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const loginIdentifier = String(formData.get('identifier') || '').trim();
    const loginPassword = String(formData.get('password') || '');
    try {
      const { user } = await api.unifiedLogin(loginIdentifier, loginPassword);
      const path = dashboardPath(user?.role);
      if (!path) {
        setError('The server returned an invalid account role.');
        return;
      }
      window.location.replace(path);
    } catch (requestError) {
      setError(requestError.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingSession) {
    return (
      <main className="account-page">
        <div className="account-loading"><span className="loader" />Checking your session</div>
      </main>
    );
  }

  return (
    <main className="account-page account-page-login">
      <div className="account-login-layout">
        <section className="account-card account-login-card" aria-labelledby="login-title">
          <div className="account-heading">
            <h1 id="login-title">Sign in</h1>
          </div>
          {registered && (
            <div className="account-notice account-notice-success" role="status">
              <CheckCircle2 size={18} />
              <span>Registration complete. Sign in with your first name and password.</span>
            </div>
          )}
          {error && <div className="account-notice account-notice-error" role="alert">{error}</div>}
          <form className="account-form" onSubmit={submit}>
            <label>
              <span>Username or First Name</span>
              <input
                autoComplete="username"
                name="identifier"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                required
                maxLength={80}
              />
            </label>
            <label>
              <span>Password</span>
              <PasswordField
                name="password"
                label="password"
                shown={passwordShown}
                onToggle={() => setPasswordShown((shown) => !shown)}
                autoComplete="current-password"
                required
              />
            </label>
            <button className="account-submit" type="submit" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} />
            </button>
          </form>
          <p className="account-switch">New student? <a href="/register">Register here</a></p>
          <a className="account-back-link" href="/"><ArrowLeft size={16} /> Back to Home</a>
        </section>
        <div className="account-login-illustration">
          <img
            src={campusStudentsIllustration}
            alt="Students standing together in front of a campus building."
          />
        </div>
      </div>
    </main>
  );
}

function SelectField({ label, name, value, options, onChange, disabled, placeholder = 'Select an option' }) {
  return (
    <label>
      <span>{label}</span>
      <select name={name} value={value} onChange={onChange} required disabled={disabled}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{option.name}</option>
        ))}
      </select>
    </label>
  );
}

function ReferenceError({ message, onRetry }) {
  return (
    <div className="account-reference-error" role="alert">
      <span>{message}</span>
      <button type="button" onClick={onRetry}>Retry</button>
    </div>
  );
}

export function RegistrationPage() {
  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [loadingDepartments, setLoadingDepartments] = useState(true);
  const [referenceRetry, setReferenceRetry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    setLoadingDepartments(true);
    setDepartmentError('');
    api.publicDepartments(controller.signal)
      .then(setDepartments)
      .catch((requestError) => {
        if (requestError?.name !== 'AbortError') setDepartmentError(requestError?.message || 'Unable to load departments. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDepartments(false);
      });
    return () => controller.abort();
  }, [referenceRetry]);

  useEffect(() => subscribeToDepartmentUpdates(() => {
    setReferenceRetry((attempt) => attempt + 1);
  }), []);

  useEffect(() => {
    function refreshVisibleRegistrationOptions() {
      if (document.visibilityState === 'visible') {
        setReferenceRetry((attempt) => attempt + 1);
      }
    }
    window.addEventListener('focus', refreshVisibleRegistrationOptions);
    const interval = window.setInterval(refreshVisibleRegistrationOptions, 30000);
    return () => {
      window.removeEventListener('focus', refreshVisibleRegistrationOptions);
      window.clearInterval(interval);
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const nextErrors = {};
    const phoneNumber = String(values.phoneNumber || '').trim();
    const phoneDigits = phoneNumber.replace(/\D/g, '');
    if (!/^\+?[0-9().\-\s]{7,30}$/.test(phoneNumber) || phoneDigits.length < 7 || phoneDigits.length > 15) {
      nextErrors.phoneNumber = 'Enter a phone number containing 7 to 15 digits.';
    }
    if (String(values.password || '').length < 4 || String(values.password || '').length > 8) {
      nextErrors.password = 'Password must be 4 to 8 characters.';
    }
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await api.registerStudent(values);
      window.location.replace('/login?registered=1');
    } catch (requestError) {
      setError(requestError.message || 'Unable to complete registration. Please try again.');
      setFieldErrors(requestError.details?.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="account-page account-page-registration">
      <section className="account-card account-card-registration" aria-labelledby="register-title">
        <a className="account-brand account-registration-brand" href="/" aria-label="Mekdela Amba Campus Gubae home">
          <span className="account-brand-icon"><GraduationCap size={27} /></span>
          <span><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Registration System</small></span>
        </a>
        <div className="account-heading account-heading-registration">
          <h1 id="register-title">Student Registration</h1>
        </div>
        {error && <div className="account-notice account-notice-error" role="alert">{error}</div>}
        <form className="account-form account-registration-form" onSubmit={submit}>
          <label>
            <span>First Name</span>
            <input name="firstName" autoComplete="given-name" maxLength={80} required />
            {fieldErrors.firstName && <small className="account-field-error">{fieldErrors.firstName}</small>}
          </label>
          <label>
            <span>Last Name</span>
            <input name="lastName" autoComplete="family-name" maxLength={80} required />
            {fieldErrors.lastName && <small className="account-field-error">{fieldErrors.lastName}</small>}
          </label>
          <label>
            <span>Phone Number</span>
            <input name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} required />
            {fieldErrors.phoneNumber && <small className="account-field-error">{fieldErrors.phoneNumber}</small>}
          </label>
          <SelectField
            label="Department"
            name="departmentId"
            value={departmentId}
            options={departments}
            disabled={loadingDepartments || departments.length === 0}
            placeholder={loadingDepartments ? 'Loading departments…' : 'Select a department'}
            onChange={(event) => setDepartmentId(event.target.value)}
          />
          {departmentError && <ReferenceError message={departmentError} onRetry={() => setReferenceRetry((attempt) => attempt + 1)} />}
          {!loadingDepartments && !departmentError && !departments.length && (
            <div className="account-reference-error" role="status"><span>No active departments are available.</span><button type="button" onClick={() => setReferenceRetry((attempt) => attempt + 1)}>Refresh</button></div>
          )}
          {fieldErrors.departmentId && <small className="account-field-error">{fieldErrors.departmentId}</small>}
          <label>
            <span>Region</span>
            <input name="regionName" autoComplete="address-level1" maxLength={80} required />
            <small className="account-field-hint">New location names are recorded when registration succeeds.</small>
            {fieldErrors.regionName && <small className="account-field-error">{fieldErrors.regionName}</small>}
          </label>
          <label>
            <span>Zone</span>
            <input name="zoneName" autoComplete="address-level2" maxLength={80} required />
            <small className="account-field-hint">This zone will be recorded under the region you entered.</small>
            {fieldErrors.zoneName && <small className="account-field-error">{fieldErrors.zoneName}</small>}
          </label>
          <label>
            <span>Woreda</span>
            <input name="woredaName" autoComplete="address-level3" maxLength={80} required />
            <small className="account-field-hint">This woreda will be recorded under the zone you entered.</small>
            {fieldErrors.woredaName && <small className="account-field-error">{fieldErrors.woredaName}</small>}
          </label>
          <label className="account-password-field">
            <span>Password</span>
            <input name="password" type="password" autoComplete="new-password" minLength={4} maxLength={8} required />
            <small className="account-field-hint">Choose 4 to 8 characters.</small>
            {fieldErrors.password && <small className="account-field-error">{fieldErrors.password}</small>}
          </label>
          <button
            className="account-submit account-registration-submit"
            type="submit"
            disabled={submitting || loadingDepartments || !departments.length}
          >
            {submitting ? 'Submitting registration…' : 'Create Student Account'} <ArrowRight size={17} />
          </button>
        </form>
        <p className="account-switch">Already registered? <a href="/login">Sign in</a></p>
        <a className="account-back-link" href="/"><ArrowLeft size={16} /> Back to Home</a>
      </section>
    </main>
  );
}
