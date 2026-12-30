import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import PasswordField from './components/PasswordField.jsx';
import FooterCredit from './components/FooterCredit.jsx';
import loginCrest from './assets/login-crest.webp';
import { api } from './services/api.js';
import { useBranding } from './BrandingContext.jsx';
import LogoImage from './components/LogoImage.jsx';
import { passwordLengthError } from './utils/passwordValidation.js';
import { GENDER_OPTIONS } from './utils/studentFields.js';
import { YEAR_LEVELS } from '../shared/yearLevels.js';
import { translateText, useTranslation } from './i18n/TranslationProvider.jsx';
import './account-pages.css';

function amharicText(value) {
  return translateText(value, 'am');
}

function dashboardPath(role) {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'student') return '/student/dashboard';
  return '';
}

function fieldErrorValue(errors, field) {
  const value = errors?.[field];
  return Array.isArray(value) ? value[0] : value;
}

export function LoginPage() {
  const { t } = useTranslation();
  const [checkingSession, setCheckingSession] = useState(true);
  const [identifier, setIdentifier] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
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
    setFieldErrors({});
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const loginIdentifier = String(formData.get('identifier') || '').trim();
    const loginPassword = String(formData.get('password') || '');
    try {
      const { user, redirectTo } = await api.unifiedLogin(loginIdentifier, loginPassword);
      const path = dashboardPath(user?.role);
      if (!path) {
        setError('The server returned an invalid account role.');
        return;
      }
      window.location.replace(redirectTo === path ? redirectTo : path);
    } catch (requestError) {
      const validationErrors = requestError?.details?.fieldErrors || requestError?.details;
      if (
        validationErrors
        && typeof validationErrors === 'object'
        && (validationErrors.identifier || validationErrors.password)
      ) {
        setFieldErrors({
          identifier: fieldErrorValue(validationErrors, 'identifier'),
          password: fieldErrorValue(validationErrors, 'password'),
        });
      } else {
        setError(requestError.message || 'Unable to sign in. Please try again.');
      }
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
        <FooterCredit />
      </div>
    );
  }

  return (
    <div className="account-layout">
      <main className="account-page account-page-login">
        <div className="account-login-layout">
          <section className="account-card account-login-card" aria-labelledby="login-title">
            <div className="account-heading">
              <h1 id="login-title">{t('Sign In')}</h1>
            </div>
            {registered && (
              <div className="account-notice account-notice-success" role="status">
                <CheckCircle2 size={18} />
                <span>{t('Registration complete. Sign in with your username or first name and password.')}</span>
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
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  aria-describedby={fieldErrors.identifier ? 'login-identifier-error' : undefined}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    setFieldErrors((current) => ({ ...current, identifier: undefined }));
                  }}
                  placeholder={t('Enter your username or first name')}
                  required
                  maxLength={100}
                />
                {fieldErrors.identifier && <small id="login-identifier-error" className="account-field-error" role="alert">{t(fieldErrors.identifier)}</small>}
              </label>
              <label>
                <span>{t('Password')}</span>
                <PasswordField
                  name="password"
                  label="Password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  onChange={() => setFieldErrors((current) => ({ ...current, password: undefined }))}
                />
                {fieldErrors.password && <small id="login-password-error" className="account-field-error" role="alert">{t(fieldErrors.password)}</small>}
              </label>
              <button className="account-submit" type="submit" disabled={submitting}>
                {submitting ? t('Signing in…') : t('Sign in')} <ArrowRight size={17} />
              </button>
            </form>
            <p className="account-switch">{t('New student?')} <a href="/register">{t('Register here')}</a></p>
            <a className="account-back-link" href="/"><ArrowLeft size={16} /> {t('Back to Home')}</a>
          </section>
          <div className="account-login-crest">
            <img src={loginCrest} alt="Gold Ethiopian Orthodox cross crest" />
          </div>
        </div>
      </main>
      <FooterCredit />
    </div>
  );
}

function SelectField({ label, name, value, options, onChange, disabled, required = true, invalid = false, placeholder = 'Select an option', loading = false, loadingLabel = 'Loading departments…' }) {
  const { t } = useTranslation();
  return (
    <label>
      <span>{t(label)}</span>
      <select name={name} value={value} onChange={onChange} required={required} disabled={disabled} aria-invalid={invalid}>
        <option value="">{t(placeholder)}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{t(option.name)}</option>
        ))}
      </select>
      {loading && <small className="account-select-loading" role="status"><span className="loader" />{t(loadingLabel)}</small>}
    </label>
  );
}

function ReferenceError({ message, onRetry }) {
  const t = amharicText;
  return (
    <div className="account-reference-error" role="alert">
      <span>{t(message)}</span>
      <button type="button" onClick={onRetry}>{t('Retry')}</button>
    </div>
  );
}

export function RegistrationPage() {
  const { t } = useTranslation();
  const { logoSrc } = useBranding();
  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departmentRetry, setDepartmentRetry] = useState(0);
  const [loadingDepartments, setLoadingDepartments] = useState(true);
  const [years, setYears] = useState([]);
  const [yearError, setYearError] = useState('');
  const [registrationYearId, setRegistrationYearId] = useState('');
  const [yearRetry, setYearRetry] = useState(0);
  const [loadingYears, setLoadingYears] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const submittingRef = useRef(false);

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
  }, [departmentRetry]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingYears(true);
    setYearError('');
    api.publicYears(controller.signal)
      .then(setYears)
      .catch((requestError) => {
        if (requestError?.name !== 'AbortError') setYearError(requestError?.message || 'Unable to load years. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingYears(false);
      });
    return () => controller.abort();
  }, [yearRetry]);

  async function submit(event) {
    event.preventDefault();
    if (submittingRef.current) return;
    setError('');
    setFieldErrors({});
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const nextErrors = {};
    const firstName = String(values.firstName || '').trim();
    const middleName = String(values.middleName || '').trim();
    const lastName = String(values.lastName || '').trim();
    const spiritualName = String(values.spiritualName || '').trim();
    const birthYear = Number(values.birthYear);
    const email = String(values.email || '').trim();
    const phoneNumber = String(values.phoneNumber || '').trim();
    const gender = String(values.gender || '');
    const yearLevel = String(values.yearLevel || '');
    if (!firstName) nextErrors.firstName = 'First name is required.';
    else if (!/^[\p{L}\p{M} ]+$/u.test(firstName)) {
      nextErrors.firstName = 'Enter your name using letters only.';
    }
    if (!middleName) nextErrors.middleName = 'Middle name is required.';
    else if (!/^[\p{L}\p{M} ]+$/u.test(middleName)) {
      nextErrors.middleName = 'Enter your name using letters only.';
    }
    if (!lastName) nextErrors.lastName = 'Last name is required.';
    else if (!/^[\p{L}\p{M} ]+$/u.test(lastName)) {
      nextErrors.lastName = 'Enter your name using letters only.';
    }
    if (spiritualName && Array.from(spiritualName).length < 2) nextErrors.spiritualName = 'Spiritual name must be at least 2 characters.';
    else if (spiritualName && Array.from(spiritualName).length > 100) nextErrors.spiritualName = 'Spiritual name must be 100 characters or fewer.';
    else if (spiritualName && !/^[\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]+$/u.test(spiritualName)) nextErrors.spiritualName = 'Spiritual name must use Amharic (Ethiopic) or English letters.';
    if (!Number.isInteger(birthYear) || String(values.birthYear || '').length !== 4) nextErrors.birthYear = 'Birth Year (E.C.) must be a 4-digit year.';
    if (!email) nextErrors.email = 'Email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) nextErrors.email = 'Enter a valid email address.';
    if (!/^0[79][0-9]{8}$/.test(phoneNumber)) {
      nextErrors.phoneNumber = 'Enter 10 digits starting with 09 or 07.';
    }
    if (!GENDER_OPTIONS.some((option) => option.value === gender)) nextErrors.gender = 'Please select M or F.';
    if (!YEAR_LEVELS.includes(yearLevel)) nextErrors.yearLevel = 'Select a year level.';
    if (!departmentId) nextErrors.departmentId = 'Select a department.';
    if (!registrationYearId) nextErrors.registrationYearId = 'Select a year.';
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

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await api.registerStudent({
        firstName,
        middleName,
        lastName,
        spiritualName,
        birthYear,
        email: email || null,
        phoneNumber,
        gender,
        yearLevel,
        departmentId,
        registrationYearId,
        regionName: String(values.regionName || '').trim(),
        zoneName: String(values.zoneName || '').trim(),
        woredaName: String(values.woredaName || '').trim(),
        password: String(values.password || ''),
      });
      window.location.replace('/login?registered=1');
    } catch (requestError) {
      const duplicateMessage = requestError.status === 409
        && requestError.details?.existingStudentId
        ? requestError.details.duplicateField === 'email'
          ? 'A student with this email address is already registered.'
          : 'A student with this mobile number is already registered.'
        : null;
      setError(duplicateMessage || requestError.message || 'Unable to complete registration. Please try again.');
      setFieldErrors(requestError.details?.fieldErrors || {});
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="account-layout">
      <main className="account-registration-layout">
        <aside className="account-registration-sidebar" aria-labelledby="registration-sidebar-title">
          <div className="account-registration-sidebar-content">
            <div className="account-registration-logo">
              <LogoImage src={logoSrc} alt="Mekdela Amba Campus Gubae circular logo" />
            </div>
            <span className="account-registration-accent" aria-hidden="true" />
            <h1 id="registration-sidebar-title">{t('Student Registration')}</h1>
            <p>{t('Create your student account.')}</p>
          </div>
        </aside>
        <div className="account-page-registration">
          <section className="account-card account-card-registration" aria-labelledby="register-title">
          <div className="account-heading account-heading-registration">
            <h2 id="register-title">{t('Create your account')}</h2>
            <p>{t('Enter your details to get started.')}</p>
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
            <span>{t('Middle Name')}</span>
            <input name="middleName" autoComplete="additional-name" maxLength={80} required aria-invalid={Boolean(fieldErrors.middleName)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^\p{L}\p{M} ]/gu, '');
              setFieldErrors((current) => ({ ...current, middleName: undefined }));
            }} />
            {fieldErrors.middleName && <small className="account-field-error">{t(fieldErrors.middleName)}</small>}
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
            <span>{t('Spiritual Name')} <small>{t('(optional)')}</small></span>
            <input name="spiritualName" maxLength={100} aria-invalid={Boolean(fieldErrors.spiritualName)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]/gu, '');
              setFieldErrors((current) => ({ ...current, spiritualName: undefined }));
            }} />
            {fieldErrors.spiritualName && <small className="account-field-error">{t(fieldErrors.spiritualName)}</small>}
          </label>
          <label>
            <span>{t('Birth Year (E.C.)')}</span>
            <input name="birthYear" type="number" inputMode="numeric" step="1" required aria-invalid={Boolean(fieldErrors.birthYear)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^0-9]/g, '').slice(0, 4);
              setFieldErrors((current) => ({ ...current, birthYear: undefined }));
            }} />
            {fieldErrors.birthYear && <small className="account-field-error">{t(fieldErrors.birthYear)}</small>}
          </label>
          <fieldset className="account-gender-field" aria-invalid={Boolean(fieldErrors.gender)} aria-describedby={fieldErrors.gender ? 'registration-gender-error' : undefined}>
            <legend>{t('Gender')}</legend>
            <div className="account-gender-options">
              {GENDER_OPTIONS.map(({ value, label }) => (
                <label key={value}>
                  <input type="radio" name="gender" value={value} required onChange={() => setFieldErrors((current) => ({ ...current, gender: undefined }))} />
                  {t(label)}
                </label>
              ))}
            </div>
            {fieldErrors.gender && <small id="registration-gender-error" className="account-field-error" role="alert">{t(fieldErrors.gender)}</small>}
          </fieldset>
          <label>
            <span>{t('Email')}</span>
            <input type="email" name="email" autoComplete="email" maxLength={254} required aria-invalid={Boolean(fieldErrors.email)} onChange={() => setFieldErrors((current) => ({ ...current, email: undefined }))} />
            {fieldErrors.email && <small className="account-field-error">{t(fieldErrors.email)}</small>}
          </label>
          <label>
            <span>{t('Mobile Number')}</span>
            <input name="phoneNumber" type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} required aria-invalid={Boolean(fieldErrors.phoneNumber)} onChange={(event) => {
              event.target.value = event.target.value.replace(/[^0-9]/g, '').slice(0, 10);
              setFieldErrors((current) => ({ ...current, phoneNumber: undefined }));
            }} />
            {fieldErrors.phoneNumber && <small className="account-field-error">{t(fieldErrors.phoneNumber)}</small>}
          </label>
          <SelectField
            label="Department"
            name="departmentId"
            value={departmentId}
            options={departments}
            disabled={loadingDepartments || departments.length === 0}
            required
            invalid={Boolean(fieldErrors.departmentId)}
            placeholder={loadingDepartments ? 'Loading departments…' : 'Select a department'}
            loading={loadingDepartments}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setFieldErrors((current) => ({ ...current, departmentId: undefined }));
            }}
          />
          {departmentError && <ReferenceError message={departmentError} onRetry={() => setDepartmentRetry((attempt) => attempt + 1)} />}
          {!loadingDepartments && !departmentError && !departments.length && (
            <div className="account-reference-error" role="status"><span>{t('No active departments are available.')}</span><button type="button" onClick={() => setDepartmentRetry((attempt) => attempt + 1)}>{t('Refresh')}</button></div>
          )}
          {fieldErrors.departmentId && <small className="account-field-error">{t(fieldErrors.departmentId)}</small>}
          <SelectField
            label="Year (E.C.)"
            name="registrationYearId"
            value={registrationYearId}
            options={years.map((year) => ({ id: year.id, name: String(year.year) }))}
            disabled={loadingYears || years.length === 0}
            required
            invalid={Boolean(fieldErrors.registrationYearId)}
            placeholder={loadingYears ? 'Loading years…' : 'Select a year'}
            loading={loadingYears}
            loadingLabel="Loading years…"
            onChange={(event) => {
              setRegistrationYearId(event.target.value);
              setFieldErrors((current) => ({ ...current, registrationYearId: undefined }));
            }}
          />
          {yearError && <ReferenceError message={yearError} onRetry={() => setYearRetry((attempt) => attempt + 1)} />}
          {!loadingYears && !yearError && !years.length && (
            <div className="account-reference-error" role="status"><span>{t('No active years are available.')}</span><button type="button" onClick={() => setYearRetry((attempt) => attempt + 1)}>{t('Refresh')}</button></div>
          )}
          {fieldErrors.registrationYearId && <small className="account-field-error">{t(fieldErrors.registrationYearId)}</small>}
          <label>
            <span>{t('Year Level')}</span>
            <select name="yearLevel" defaultValue="" required aria-invalid={Boolean(fieldErrors.yearLevel)} onChange={() => setFieldErrors((current) => ({ ...current, yearLevel: undefined }))}>
              <option value="" disabled>{t('Select Year Level')}</option>
              {YEAR_LEVELS.map((level) => <option key={level} value={level}>{t(level)}</option>)}
            </select>
            {fieldErrors.yearLevel && <small className="account-field-error">{t(fieldErrors.yearLevel)}</small>}
          </label>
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
              minLength={8}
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
            disabled={submitting || loadingDepartments || !departments.length || !departmentId}
          >
            {submitting ? t('Creating...') : t('Create Student Account')} <ArrowRight size={17} />
          </button>
        </form>
        <div className="account-registration-footer">
          <p className="account-switch">{t('Already registered?')} <a href="/login">{t('Login here')}</a></p>
          <a className="account-back-link" href="/"><ArrowLeft size={16} /> {t('Back to Home')}</a>
        </div>
        </section>
        </div>
      </main>
      <FooterCredit />
    </div>
  );
}
