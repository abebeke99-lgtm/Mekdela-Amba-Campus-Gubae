import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import PasswordField from './components/PasswordField.jsx';
import loginCrest from './assets/login-crest.png';
import { api } from './services/api.js';
import { subscribeToDepartmentUpdates } from './services/departmentEvents.js';
import { passwordLengthError } from './utils/passwordValidation.js';
import { GENDER_OPTIONS } from './utils/studentFields.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import './account-pages.css';

function dashboardPath(role) {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'student') return '/student/dashboard';
  return '';
}

export function LoginPage() {
  const { t } = useTranslation();
  const [checkingSession, setCheckingSession] = useState(true);
  const [identifier, setIdentifier] = useState('');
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
      <div className="account-layout">
        <main className="account-page">
          <div className="account-loading"><span className="loader" />{t('Checking your session')}</div>
        </main>
      </div>
    );
  }

  return (
    <div className="account-layout">
      <main className="account-page account-page-login">
        <div className="account-login-layout">
          <section className="account-card account-login-card" aria-labelledby="login-title">
            <div className="account-heading">
              <h1 id="login-title">{t('Sign in')}</h1>
            </div>
            {registered && (
              <div className="account-notice account-notice-success" role="status">
                <CheckCircle2 size={18} />
                <span>{t('Registration complete. Sign in with your first name and password.')}</span>
              </div>
            )}
            {error && <div className="account-notice account-notice-error" role="alert">{t(error)}</div>}
            <form className="account-form" onSubmit={submit}>
              <label>
                <span>{t('Username or First Name')}</span>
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
                <span>{t('Password')}</span>
                <PasswordField
                  name="password"
                  label="Password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button className="account-submit" type="submit" disabled={submitting}>
                {submitting ? t('Signing in…') : t('Sign in')} <ArrowRight size={17} />
              </button>
            </form>
            <p className="account-switch">{t('New student?')} <a href="/register">{t('Register here')}</a></p>
            <a className="account-back-link" href="/"><ArrowLeft size={16} /> {t('Back to Home')}</a>
          </section>
          <div className="account-login-crest">
            <img src={loginCrest} alt="Gold Ethiopian Orthodox cross crest." />
          </div>
        </div>
      </main>
    </div>
  );
}

function SelectField({ label, name, value, options, onChange, disabled, required = true, invalid = false, placeholder = 'Select an option' }) {
  const { t } = useTranslation();
  return (
    <label>
      <span>{t(label)}</span>
      <select name={name} value={value} onChange={onChange} required={required} disabled={disabled} aria-invalid={invalid}>
        <option value="">{t(placeholder)}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{option.name}</option>
        ))}
      </select>
    </label>
  );
}

function ReferenceError({ message, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="account-reference-error" role="alert">
      <span>{t(message)}</span>
      <button type="button" onClick={onRetry}>{t('Retry')}</button>
    </div>
  );
}

export function RegistrationPage() {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [yearLevel, setYearLevel] = useState('');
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
    const firstName = String(values.firstName || '').trim();
    const lastName = String(values.lastName || '').trim();
    const phoneNumber = String(values.phoneNumber || '').trim();
    const gender = String(values.gender || '');
    const departmentRequired = !['Remedial', '12th Grade'].includes(yearLevel);
    if (!firstName) nextErrors.firstName = 'First name is required.';
    else if (!/^[\p{L}\p{M} ]+$/u.test(firstName)) {
      nextErrors.firstName = 'Enter your name using letters only.';
    }
    if (!lastName) nextErrors.lastName = 'Last name is required.';
    else if (!/^[\p{L}\p{M} ]+$/u.test(lastName)) {
      nextErrors.lastName = 'Enter your name using letters only.';
    }
    if (!/^0[79][0-9]{8}$/.test(phoneNumber)) {
      nextErrors.phoneNumber = 'Enter 10 digits starting with 09 or 07.';
    }
    if (!GENDER_OPTIONS.some((option) => option.value === gender)) nextErrors.gender = 'Please select M or F.';
    if (!['Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'].includes(yearLevel)) {
      nextErrors.yearLevel = 'Select a year level.';
    }
    if (departmentRequired && !departmentId) nextErrors.departmentId = 'Select a department.';
    const passwordError = passwordLengthError(String(values.password || ''));
    if (passwordError) nextErrors.password = passwordError;
    for (const [field, label] of [
      ['regionName', 'Region'],
      ['zoneName', 'Zone'],
      ['woredaName', 'Woreda'],
    ]) {
      const location = String(values[field] || '').trim();
      if (!location) nextErrors[field] = `${label} is required.`;
      else if (location.length > 100) nextErrors[field] = `${label} must be 100 characters or fewer.`;
    }
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await api.registerStudent({
        ...values,
        firstName,
        lastName,
        phoneNumber,
        gender,
        yearLevel,
        departmentId: departmentRequired ? departmentId : null,
        regionName: String(values.regionName || '').trim(),
        zoneName: String(values.zoneName || '').trim(),
        woredaName: String(values.woredaName || '').trim(),
      });
      window.location.replace('/login?registered=1');
    } catch (requestError) {
      setError(requestError.message || 'Unable to complete registration. Please try again.');
      setFieldErrors(requestError.details?.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="account-layout">
      <main className="account-page account-page-registration">
        <section className="account-card account-card-registration" aria-labelledby="register-title">
        <div className="account-heading account-heading-registration">
          <h1 id="register-title">{t('Student Registration')}</h1>
        </div>
        {error && <div className="account-notice account-notice-error" role="alert">{t(error)}</div>}
        <form className="account-form account-registration-form" onSubmit={submit} noValidate>
          <label>
            <span>{t('First Name')}</span>
            <input name="firstName" autoComplete="given-name" maxLength={80} required aria-invalid={Boolean(fieldErrors.firstName)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^\p{L}\p{M} ]/gu, '');
              setFieldErrors((current) => ({ ...current, firstName: undefined }));
            }} />
            {fieldErrors.firstName && <small className="account-field-error">{t(fieldErrors.firstName)}</small>}
          </label>
          <label>
            <span>{t('Last Name')}</span>
            <input name="lastName" autoComplete="family-name" maxLength={80} required aria-invalid={Boolean(fieldErrors.lastName)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^\p{L}\p{M} ]/gu, '');
              setFieldErrors((current) => ({ ...current, lastName: undefined }));
            }} />
            {fieldErrors.lastName && <small className="account-field-error">{t(fieldErrors.lastName)}</small>}
          </label>
          <label>
            <span>{t('Mobile Phone')}</span>
            <input name="phoneNumber" type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} required aria-invalid={Boolean(fieldErrors.phoneNumber)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^0-9]/g, '').slice(0, 10);
              setFieldErrors((current) => ({ ...current, phoneNumber: undefined }));
            }} />
            {fieldErrors.phoneNumber && <small className="account-field-error">{t(fieldErrors.phoneNumber)}</small>}
          </label>
          <fieldset className="account-gender-field" aria-invalid={Boolean(fieldErrors.gender)} aria-describedby={fieldErrors.gender ? 'registration-gender-error' : undefined}>
            <legend>{t('Gender')}</legend>
            <div className="account-gender-options">
              {GENDER_OPTIONS.map(({ value }) => (
                <label key={value}>
                  <input type="radio" name="gender" value={value} required onChange={() => setFieldErrors((current) => ({ ...current, gender: undefined }))} />
                  {value}
                </label>
              ))}
            </div>
            {fieldErrors.gender && <small id="registration-gender-error" className="account-field-error" role="alert">{t(fieldErrors.gender)}</small>}
          </fieldset>
          <label>
            <span>{t('Year Level')}</span>
            <select name="yearLevel" value={yearLevel} required aria-invalid={Boolean(fieldErrors.yearLevel)} onChange={(event) => {
              const nextYearLevel = event.target.value;
              setYearLevel(nextYearLevel);
              setFieldErrors((current) => ({ ...current, yearLevel: undefined, departmentId: undefined }));
              if (['Remedial', '12th Grade'].includes(nextYearLevel)) setDepartmentId('');
            }}>
              <option value="">{t('Select Year Level')}</option>
              {['Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'].map((level) => <option key={level} value={level}>{t(level)}</option>)}
            </select>
            {fieldErrors.yearLevel && <small className="account-field-error">{t(fieldErrors.yearLevel)}</small>}
          </label>
          <SelectField
            label="Department"
            name="departmentId"
            value={departmentId}
            options={departments}
            disabled={loadingDepartments || departments.length === 0 || ['Remedial', '12th Grade'].includes(yearLevel)}
            required={!['Remedial', '12th Grade'].includes(yearLevel)}
            invalid={Boolean(fieldErrors.departmentId)}
            placeholder={loadingDepartments ? 'Loading departments…' : 'Select a department'}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setFieldErrors((current) => ({ ...current, departmentId: undefined }));
            }}
          />
          {departmentError && <ReferenceError message={departmentError} onRetry={() => setReferenceRetry((attempt) => attempt + 1)} />}
          {!loadingDepartments && !departmentError && !departments.length && (
            <div className="account-reference-error" role="status"><span>{t('No active departments are available.')}</span><button type="button" onClick={() => setReferenceRetry((attempt) => attempt + 1)}>{t('Refresh')}</button></div>
          )}
          {fieldErrors.departmentId && <small className="account-field-error">{t(fieldErrors.departmentId)}</small>}
          <label>
            <span>{t('Region')}</span>
            <input
              name="regionName"
              autoComplete="address-level1"
              maxLength={100}
              required
              aria-invalid={Boolean(fieldErrors.regionName)}
              onChange={() => setFieldErrors((current) => ({ ...current, regionName: undefined }))}
            />
            {fieldErrors.regionName && <small className="account-field-error">{t(fieldErrors.regionName)}</small>}
          </label>
          <label>
            <span>{t('Zone')}</span>
            <input
              name="zoneName"
              autoComplete="address-level2"
              maxLength={100}
              required
              aria-invalid={Boolean(fieldErrors.zoneName)}
              onChange={() => setFieldErrors((current) => ({ ...current, zoneName: undefined }))}
            />
            {fieldErrors.zoneName && <small className="account-field-error">{t(fieldErrors.zoneName)}</small>}
          </label>
          <label>
            <span>{t('Woreda')}</span>
            <input
              name="woredaName"
              autoComplete="address-level3"
              maxLength={100}
              required
              aria-invalid={Boolean(fieldErrors.woredaName)}
              onChange={() => setFieldErrors((current) => ({ ...current, woredaName: undefined }))}
            />
            {fieldErrors.woredaName && <small className="account-field-error">{t(fieldErrors.woredaName)}</small>}
          </label>
          <label className="account-password-field">
            <span>{t('Password')}</span>
            <PasswordField
              name="password"
              label="Password"
              autoComplete="new-password"
              minLength={12}
              required
              aria-invalid={Boolean(fieldErrors.password)}
              onChange={(event) => {
                const passwordError = event.target.value ? passwordLengthError(event.target.value) : '';
                setFieldErrors((current) => ({
                  ...current,
                  password: passwordError || undefined,
                }));
              }}
            />
            {fieldErrors.password && <small className="account-field-error">{t(fieldErrors.password)}</small>}
          </label>
          <button
            className="account-submit account-registration-submit"
            type="submit"
            disabled={submitting || (!['Remedial', '12th Grade'].includes(yearLevel) && (loadingDepartments || !departments.length))}
          >
            {submitting ? t('Submitting registration…') : t('Create Student Account')} <ArrowRight size={17} />
          </button>
        </form>
        <div className="account-registration-footer">
          <p className="account-switch">{t('Already registered?')} <a href="/login">{t('Login here')}</a></p>
          <a className="account-back-link" href="/"><ArrowLeft size={16} /> {t('Back to Home')}</a>
        </div>
        </section>
      </main>
    </div>
  );
}
