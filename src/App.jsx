import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserRound,
  UserRoundPen,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import PasswordField from './components/PasswordField.jsx';
import StudentInformationView from './components/StudentInformationView.jsx';
import StudentInformationEditor from './components/StudentInformationEditor.jsx';
import FooterCredit from './components/FooterCredit.jsx';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import { passwordLengthError } from './utils/passwordValidation.js';
import { useBranding } from './BrandingContext.jsx';
import LogoImage from './components/LogoImage.jsx';

const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'My Information', icon: UserRound },
  { label: 'Settings', icon: Settings },
];

function resource(payload, key) {
  if (payload && Object.hasOwn(payload, key)) return payload[key];
  if (payload?.data && Object.hasOwn(payload.data, key)) return payload.data[key];
  if (payload && Object.hasOwn(payload, 'data')) return payload.data;
  return payload;
}

function accountFrom(payload) {
  if (payload && Object.hasOwn(payload, 'user')) return payload.user;
  return payload?.student ?? payload?.user ?? payload?.account ?? payload?.data ?? payload;
}

function hasStudentRole(student) {
  const role = String(student?.role || '').toLowerCase();
  return role === 'student';
}

function displayName(profile, fallback = '') {
  const firstName = profile?.firstName || '';
  const middleName = profile?.middleName || '';
  const lastName = profile?.lastName || '';
  return [firstName, middleName, lastName].filter(Boolean).join(' ') || fallback;
}

function departmentName(profile) {
  return profile?.department?.name || profile?.departmentName || '—';
}

function displayStatus(status) {
  return String(status || 'Pending').replaceAll('_', ' ');
}

function fieldErrorText(errors, field) {
  const error = errors?.[field];
  return Array.isArray(error) ? error[0] : error;
}

const studentNameCharacters = /^[\p{L}\p{M} '\u2019-]+$/u;

function studentNameError(value, required) {
  const name = value.trim();
  if (!name) return required ? 'This field is required.' : '';
  const length = Array.from(name).length;
  if (length < 2 || length > 50) return 'Name must be between 2 and 50 characters.';
  if (!studentNameCharacters.test(name)) return 'Use letters, spaces, apostrophes, or hyphens only.';
  return '';
}

function validateNameFields(values) {
  return {
    firstName: studentNameError(values.firstName, true),
    middleName: studentNameError(values.middleName, false),
    lastName: studentNameError(values.lastName, true),
  };
}

function validatePasswordFields(values, required) {
  const errors = {};
  if (!values.currentPassword && required) errors.currentPassword = 'Current password is required.';
  if (!values.newPassword && required) errors.newPassword = 'New password is required.';
  if (values.newPassword) {
    const passwordError = passwordLengthError(values.newPassword);
    if (passwordError) {
      errors.newPassword = passwordError;
    } else if (values.newPassword === values.currentPassword) {
      errors.newPassword = 'New password must be different from current password.';
    }
  }
  if (!values.confirmPassword && required) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (values.confirmPassword && values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = 'New password and confirmation do not match.';
  }
  return errors;
}

function App() {
  const { t } = useTranslation();
  const { logoSrc } = useBranding();
  const [session, setSession] = useState({ status: 'checking', student: null, error: '' });
  const [activePage, setActivePage] = useState('Dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileRetry, setProfileRetry] = useState(0);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profileFocusField, setProfileFocusField] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [notice, setNotice] = useState(null);
  const [nameFirstName, setNameFirstName] = useState('');
  const [nameMiddleName, setNameMiddleName] = useState('');
  const [nameLastName, setNameLastName] = useState('');
  const [nameOriginalFirstName, setNameOriginalFirstName] = useState('');
  const [nameOriginalMiddleName, setNameOriginalMiddleName] = useState('');
  const [nameOriginalLastName, setNameOriginalLastName] = useState('');
  const [nameFieldErrors, setNameFieldErrors] = useState({});
  const [savingName, setSavingName] = useState(false);
  const [nameChangeSuccess, setNameChangeSuccess] = useState(false);
  const [nameChangeError, setNameChangeError] = useState('');
  const [passCurrentPassword, setPassCurrentPassword] = useState('');
  const [passNewPassword, setPassNewPassword] = useState('');
  const [passConfirmPassword, setPassConfirmPassword] = useState('');
  const [passwordFieldErrors, setPasswordFieldErrors] = useState({});
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState(false);
  const [passwordChangeError, setPasswordChangeError] = useState('');

  function handleStudentError(error) {
    if (error.name === 'AbortError') return;
    if (error.status === 401 || error.status === 403) {
      setProfile(null);
      setNotice(null);
      setSession({
        status: error.status === 401 ? 'signedOut' : 'forbidden',
        student: null,
        error: error.status === 401
          ? 'Your student session has expired. Sign in again.'
          : 'Your account is not authorized to access this student portal.',
      });
      return;
    }
    setNotice({ type: 'error', text: error.message });
  }

  function openProfileEditor(field = null) {
    setProfileFocusField(field);
    setProfileEditorOpen(true);
  }

  function closeProfileEditor() {
    setProfileEditorOpen(false);
    setProfileFocusField(null);
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    api.currentUser(controller.signal)
      .then((payload) => {
        if (active) {
          const student = accountFrom(payload);
          if (!student) {
            setSession({ status: 'signedOut', student: null, error: '' });
          } else if (hasStudentRole(student)) {
            setSession({ status: 'authenticated', student, error: '' });
          } else {
            setSession({ status: 'forbidden', student: null, error: 'This account is not authorized to access the student portal.' });
          }
        }
      })
      .catch((error) => {
        if (active && error.name !== 'AbortError') {
          setSession({
            status: error.status === 403 ? 'forbidden' : 'signedOut',
            student: null,
            error: error.status === 401 ? '' : error.status === 403 ? 'Your account is not authorized to access this student portal.' : error.message,
          });
        }
      });
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    if (session.status === 'signedOut') window.location.replace('/login');
  }, [session.status]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setSidebarOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [sidebarOpen]);

  useEffect(() => {
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingProfile(true);
    setProfileError('');
    api.studentMe(controller.signal)
      .then((payload) => {
        const nextProfile = resource(payload, 'student');
        if (!nextProfile) throw new Error('The server did not return your student information.');
        setProfile(nextProfile);
        setSession((current) => ({
          ...current,
          student: { ...current.student, ...nextProfile },
        }));
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setProfileError(error.message);
        handleStudentError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProfile(false);
      });
    return () => controller.abort();
  }, [session.status, profileRetry]);

  useEffect(() => {
    if (!profile?.id) return;
    const firstName = profile.firstName || '';
    const middleName = profile.middleName || '';
    const lastName = profile.lastName || '';
    setNameFirstName(firstName);
    setNameMiddleName(middleName);
    setNameLastName(lastName);
    setNameOriginalFirstName(firstName);
    setNameOriginalMiddleName(middleName);
    setNameOriginalLastName(lastName);
    setNameFieldErrors({});
  }, [profile?.id, profile?.firstName, profile?.middleName, profile?.lastName]);

  async function saveStudentProfile(values) {
    if (savingProfile) return;
    setSavingProfile(true);
    setNotice(null);
    try {
      const updated = resource(await api.updateStudentMe(values), 'student');
      if (!updated) throw new Error('The server did not return your updated student information.');
      setProfile(updated);
      setSession((current) => ({
        ...current,
        student: { ...current.student, ...updated },
      }));
      closeProfileEditor();
      setNotice({ type: 'success', text: 'Your information has been updated.' });
    } catch (error) {
      if (error.status === 401 || error.status === 403) handleStudentError(error);
      throw error;
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.logout();
      setSession({ status: 'signedOut', student: null, error: '' });
      setProfile(null);
      setActivePage('Dashboard');
      setSidebarOpen(false);
    } catch (error) {
      handleStudentError(error);
    } finally {
      setLoggingOut(false);
    }
  }

  const nameChangesDetected = nameFirstName.trim() !== nameOriginalFirstName
    || nameMiddleName.trim() !== nameOriginalMiddleName
    || nameLastName.trim() !== nameOriginalLastName;

  function updateNameField(field, value) {
    const values = {
      firstName: nameFirstName,
      middleName: nameMiddleName,
      lastName: nameLastName,
      [field]: value,
    };
    if (field === 'firstName') setNameFirstName(value);
    if (field === 'middleName') setNameMiddleName(value);
    if (field === 'lastName') setNameLastName(value);
    setNameFieldErrors(validateNameFields(values));
    setNameChangeError('');
    setNameChangeSuccess(false);
  }

  async function handleNameSave() {
    if (savingName) return;
    const values = {
      firstName: nameFirstName.trim(),
      middleName: nameMiddleName.trim(),
      lastName: nameLastName.trim(),
    };
    const fieldErrors = validateNameFields(values);
    setNameFieldErrors(fieldErrors);
    if (Object.values(fieldErrors).some(Boolean)) return;

    setSavingName(true);
    setNameChangeError('');
    try {
      const student = resource(await api.updateStudentMeName({
        ...values,
        middleName: values.middleName || null,
      }), 'student');
      if (!student) throw new Error('The server did not return your student information.');
      setProfile(student);
      setSession((current) => ({
        ...current,
        student: { ...current.student, ...student },
      }));
      setNameFirstName(values.firstName);
      setNameMiddleName(values.middleName);
      setNameLastName(values.lastName);
      setNameOriginalFirstName(values.firstName);
      setNameOriginalMiddleName(values.middleName);
      setNameOriginalLastName(values.lastName);
      setNameChangeSuccess(true);
      setNameChangeError('');
    } catch (error) {
      if (error.status === 401 || error.status === 403) handleStudentError(error);
      const serverFieldErrors = error.details?.fieldErrors || {};
      if (Object.keys(serverFieldErrors).length) setNameFieldErrors(serverFieldErrors);
      setNameChangeError(error.message || 'Unable to update your name.');
      setNameChangeSuccess(false);
    } finally {
      setSavingName(false);
    }
  }

  function handleNameCancel() {
    setNameFirstName(nameOriginalFirstName);
    setNameMiddleName(nameOriginalMiddleName);
    setNameLastName(nameOriginalLastName);
    setNameFieldErrors({});
    setNameChangeSuccess(false);
    setNameChangeError('');
  }

  function updatePasswordField(field, value) {
    const values = {
      currentPassword: passCurrentPassword,
      newPassword: passNewPassword,
      confirmPassword: passConfirmPassword,
      [field]: value,
    };
    if (field === 'currentPassword') setPassCurrentPassword(value);
    if (field === 'newPassword') setPassNewPassword(value);
    if (field === 'confirmPassword') setPassConfirmPassword(value);
    setPasswordFieldErrors(validatePasswordFields(values, passwordSubmitted));
    setPasswordChangeError('');
    setPasswordChangeSuccess(false);
  }

  async function handlePasswordSave() {
    if (savingPassword) return;
    const values = {
      currentPassword: passCurrentPassword,
      newPassword: passNewPassword,
      confirmPassword: passConfirmPassword,
    };
    const fieldErrors = validatePasswordFields(values, true);
    setPasswordSubmitted(true);
    setPasswordFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSavingPassword(true);
    setPasswordChangeError('');
    try {
      await api.updateStudentMePassword(values);
      setPassCurrentPassword('');
      setPassNewPassword('');
      setPassConfirmPassword('');
      setPasswordFieldErrors({});
      setPasswordSubmitted(false);
      setPasswordChangeSuccess(true);
      setPasswordChangeError('');
    } catch (error) {
      if (error.status === 401 || error.status === 403) handleStudentError(error);
      const serverFieldErrors = error.details?.fieldErrors || {};
      if (Object.keys(serverFieldErrors).length) setPasswordFieldErrors(serverFieldErrors);
      setPasswordChangeError(error.message || 'Unable to update password.');
      setPasswordChangeSuccess(false);
    } finally {
      setSavingPassword(false);
    }
  }

  function handlePasswordCancel() {
    setPassCurrentPassword('');
    setPassNewPassword('');
    setPassConfirmPassword('');
    setPasswordFieldErrors({});
    setPasswordSubmitted(false);
    setPasswordChangeSuccess(false);
    setPasswordChangeError('');
  }

  if (session.status === 'checking') {
    return <main className="loading-screen"><span className="loader" />{t('Checking student session')}</main>;
  }

  if (session.status === 'forbidden') {
    return (
      <main className="login-screen">
        <section className="login-card">
          <div className="login-brand"><LogoImage src={logoSrc} /><span><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Registration System</small></span></div>
          <h1>{t('Access denied')}</h1>
          <p className="login-description" role="alert">{t(session.error)}</p>
          <button className="secondary-button" onClick={handleLogout} disabled={loggingOut}>{loggingOut ? t('Signing out…') : t('Sign out')}</button>
        </section>
      </main>
    );
  }

  if (session.status === 'signedOut' || session.status === 'signingIn') {
    return <main className="loading-screen"><span className="loader" />{t('Redirecting to sign in')}</main>;
  }

  const studentName = displayName(profile || session.student);
  const registrationStatus = profileError ? 'Unavailable' : profile?.registrationStatus || profile?.status || (profile ? 'Pending' : 'Not Registered');
  const normalizedStatus = String(registrationStatus).toLowerCase();
  const registered = ['active', 'approved'].includes(normalizedStatus)
    || (normalizedStatus.includes('register')
      && !normalizedStatus.includes('not')
      && !normalizedStatus.includes('unregister'));

  function renderMyInformationPanel() {
    return (
      <section className="panel registration-panel" aria-labelledby="student-information-title">
        <header className="panel-heading student-my-information-heading">
          <div><UserRound size={20} /><h2 id="student-information-title">{t('My Information')}</h2></div>
          <button type="button" className="student-my-information-edit" onClick={() => openProfileEditor()} disabled={!profile}>
            <UserRoundPen size={16} />{t('Edit')}
          </button>
        </header>
        <StudentInformationView student={profile || {}} onAddMissing={openProfileEditor} hideAccountIdentifiers />
      </section>
    );
  }

  return (
    <div className={`app-shell ${sidebarOpen ? 'navigation-open' : ''}`}>
      {sidebarOpen && <button className="navigation-backdrop" aria-label={t('Close navigation')} onClick={() => setSidebarOpen(false)} />}
      <aside className="sidebar" id="student-navigation">
        <a className="brand" href="#dashboard" onClick={(event) => { event.preventDefault(); setActivePage('Dashboard'); setSidebarOpen(false); }}>
          <span className="brand-mark"><LogoImage src={logoSrc} /></span>
          <span className="brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>{t('Student Management System')}</small></span>
        </a>
        <p className="sidebar-caption">{t('STUDENT PORTAL')}</p>
        <nav className="side-nav" aria-label={t('Student navigation')}>
          {NAV_ITEMS.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activePage === label ? 'active' : ''}`} aria-current={activePage === label ? 'page' : undefined} onClick={() => { setActivePage(label); setNotice(null); setSidebarOpen(false); }}>
              <Icon size={19} /><span>{t(label)}</span>
            </button>
          ))}
          <button className="nav-item logout-item" onClick={handleLogout} disabled={loggingOut}><LogOut size={19} /><span>{loggingOut ? t('Logging out…') : t('Logout')}</span></button>
        </nav>
        <div className="sidebar-footer"><ShieldCheck size={16} /><span>{t('Secure student portal')}</span></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="menu-toggle" type="button" aria-label={t(sidebarOpen ? 'Close navigation menu' : 'Open navigation menu')} aria-controls="student-navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><Menu size={21} /></button>
          <div className="topbar-page-title"><span>{t('Student portal')}</span><strong>{t(activePage)}</strong></div>
          <div className="topbar-actions">
            <div className="welcome-user"><span className="top-avatar"><UserRound size={20} /></span><span><strong>{studentName ? `${t('Welcome')}, ${studentName}` : t('Welcome')}</strong></span></div>
          </div>
        </header>

        <div className="page-content">
          <section className="student-page-intro">
            <div><p>{t(activePage === 'Dashboard' ? 'YOUR UNIVERSITY PROFILE' : 'STUDENT PORTAL')}</p><h1>{t(activePage === 'Dashboard' ? 'Registration overview' : activePage)}</h1><span>{t(activePage === 'Dashboard' ? 'Your registration status and account information at a glance.' : 'Manage your student information securely.')}</span></div>
            <span className="student-page-intro-icon"><GraduationCap size={23} /></span>
          </section>

          {notice && <div className={`notice ${notice.type}-notice`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{t(notice.text)}</span><button aria-label={t('Dismiss message')} onClick={() => setNotice(null)}><X size={16} /></button></div>}

          {activePage === 'Dashboard' && (
            <div className="dashboard-layout">
              <section className="panel status-panel">
                <header className="panel-heading"><CheckCircle2 size={20} /><h2>{t('Registration Status')}</h2></header>
                {profileError ? (
                  <div className="status-message status-error">
                    <X size={25} />
                    <div><strong>{t('Registration unavailable')}</strong><span>{t(profileError)}</span><button className="secondary-button" onClick={() => setProfileRetry((attempt) => attempt + 1)}>{t('Retry')}</button></div>
                  </div>
                ) : (
                  <div className={`status-message ${registered ? 'is-registered' : 'is-pending'}`}>
                    {registered ? <CheckCircle2 size={28} /> : <Clock3 size={28} />}
                    <div><strong>{t(displayStatus(registrationStatus))}</strong><span>{t(registered ? 'Your registration is complete.' : profile ? 'Your registration is awaiting completion or approval.' : 'No registration record was found. Contact the registrar for assistance.')}</span></div>
                  </div>
                )}
              </section>
            </div>
          )}

          {activePage === 'My Information' && (
            <section className="student-my-information-page">
              {loadingProfile ? (
                <section className="panel registration-empty"><span className="loader" />{t('Loading your information…')}</section>
              ) : profileError ? (
                <section className="panel registration-empty error-state" role="alert">
                  <span>{t(profileError)}</span>
                  <button className="secondary-button" onClick={() => setProfileRetry((attempt) => attempt + 1)}>{t('Retry')}</button>
                </section>
              ) : !profile ? (
                <section className="panel registration-empty">{t('Student information is unavailable.')}</section>
              ) : (
                renderMyInformationPanel()
              )}
            </section>
          )}

          {activePage === 'Settings' && (
            <div className="student-settings-page">
              <section className="panel student-settings-card">
                <h2>{t('Account Information')}</h2>
                <dl className="student-account-settings">
                  <div><dt>{t('Full Name')}</dt><dd>{profile ? displayName(profile) : t('Not provided')}</dd></div>
                  <div><dt>{t('Department')}</dt><dd>{profile ? departmentName(profile) : '—'}</dd></div>
                  <div><dt>{t('Account Status')}</dt><dd>{profile?.isActive === true ? t('Active') : profile?.isActive === false ? t('Inactive') : t('Not provided')}</dd></div>
                  {profile?.firstName && <div><dt>{t('Sign in with')}</dt><dd>{profile.firstName}</dd></div>}
                </dl>
              </section>

              <section className="panel student-settings-card">
                <h2>{t('Change Name')}</h2>
                <form onSubmit={(event) => { event.preventDefault(); handleNameSave(); }}>
                  <div className="student-settings-fields">
                    <label className="form-field">
                      <span>{t('First Name')}</span>
                      <input
                        autoComplete="given-name"
                        value={nameFirstName}
                        onChange={(event) => updateNameField('firstName', event.target.value)}
                        maxLength={100}
                        disabled={!profile || savingName}
                        aria-invalid={Boolean(nameFieldErrors.firstName)}
                      />
                      <small className="settings-field-note">{t('You will sign in with this first name.')}</small>
                      {fieldErrorText(nameFieldErrors, 'firstName') && <span className="form-field-error" role="alert">{t(fieldErrorText(nameFieldErrors, 'firstName'))}</span>}
                    </label>
                    <label className="form-field">
                      <span>{t('Middle Name')}</span>
                      <input
                        autoComplete="additional-name"
                        value={nameMiddleName}
                        onChange={(event) => updateNameField('middleName', event.target.value)}
                        maxLength={100}
                        disabled={!profile || savingName}
                        aria-invalid={Boolean(nameFieldErrors.middleName)}
                      />
                      {fieldErrorText(nameFieldErrors, 'middleName') && <span className="form-field-error" role="alert">{t(fieldErrorText(nameFieldErrors, 'middleName'))}</span>}
                    </label>
                    <label className="form-field">
                      <span>{t('Last Name')}</span>
                      <input
                        autoComplete="family-name"
                        value={nameLastName}
                        onChange={(event) => updateNameField('lastName', event.target.value)}
                        maxLength={100}
                        disabled={!profile || savingName}
                        aria-invalid={Boolean(nameFieldErrors.lastName)}
                      />
                      {fieldErrorText(nameFieldErrors, 'lastName') && <span className="form-field-error" role="alert">{t(fieldErrorText(nameFieldErrors, 'lastName'))}</span>}
                    </label>
                  </div>
                  <div className="student-settings-actions">
                    <button className="primary-button" type="submit" disabled={!profile || savingName || !nameChangesDetected || Object.values(nameFieldErrors).some(Boolean)}>
                      {savingName ? t('Saving…') : t('Save Changes')}
                    </button>
                    <button className="secondary-button" type="button" onClick={handleNameCancel} disabled={savingName}>{t('Cancel')}</button>
                  </div>
                </form>
                {nameChangeSuccess && <p className="settings-feedback success-notice" role="status">{t('Name updated successfully.')}</p>}
                {nameChangeError && <p className="settings-feedback error-notice" role="alert">{t(nameChangeError)}</p>}
              </section>

              <section className="panel student-settings-card">
                <h2>{t('Change Password')}</h2>
                <form onSubmit={(event) => { event.preventDefault(); handlePasswordSave(); }}>
                  <div className="student-settings-fields password-fields">
                    <label className="form-field">
                      <span>{t('Current Password')}</span>
                      <PasswordField
                        name="currentPassword"
                        label="Current Password"
                        autoComplete="current-password"
                        value={passCurrentPassword}
                        onChange={(event) => updatePasswordField('currentPassword', event.target.value)}
                        disabled={!profile || savingPassword}
                        aria-invalid={Boolean(passwordFieldErrors.currentPassword)}
                      />
                      {fieldErrorText(passwordFieldErrors, 'currentPassword') && <span className="form-field-error" role="alert">{t(fieldErrorText(passwordFieldErrors, 'currentPassword'))}</span>}
                    </label>
                    <label className="form-field">
                      <span>{t('New Password')}</span>
                      <PasswordField
                        name="newPassword"
                        label="New Password"
                        autoComplete="new-password"
                        value={passNewPassword}
                        onChange={(event) => updatePasswordField('newPassword', event.target.value)}
                        disabled={!profile || savingPassword}
                        aria-invalid={Boolean(passwordFieldErrors.newPassword)}
                      />
                      {fieldErrorText(passwordFieldErrors, 'newPassword') && <span className="form-field-error" role="alert">{t(fieldErrorText(passwordFieldErrors, 'newPassword'))}</span>}
                    </label>
                    <label className="form-field">
                      <span>{t('Confirm New Password')}</span>
                      <PasswordField
                        name="confirmPassword"
                        label="Confirm New Password"
                        autoComplete="new-password"
                        value={passConfirmPassword}
                        onChange={(event) => updatePasswordField('confirmPassword', event.target.value)}
                        disabled={!profile || savingPassword}
                        aria-invalid={Boolean(passwordFieldErrors.confirmPassword)}
                      />
                      {fieldErrorText(passwordFieldErrors, 'confirmPassword') && <span className="form-field-error" role="alert">{t(fieldErrorText(passwordFieldErrors, 'confirmPassword'))}</span>}
                    </label>
                  </div>
                  <div className="student-settings-actions">
                    <button className="primary-button" type="submit" disabled={!profile || savingPassword}>
                      {savingPassword ? t('Updating…') : t('Update Password')}
                    </button>
                    <button className="secondary-button" type="button" onClick={handlePasswordCancel} disabled={savingPassword}>{t('Cancel')}</button>
                  </div>
                </form>
                {passwordChangeSuccess && <p className="settings-feedback success-notice" role="status">{t('Password changed')}</p>}
                {passwordChangeError && <p className="settings-feedback error-notice" role="alert">{t(passwordChangeError)}</p>}
              </section>
            </div>
          )}

          {profileEditorOpen && profile && (
            <StudentInformationEditor
              student={profile}
              focusField={profileFocusField}
              saving={savingProfile}
              onCancel={closeProfileEditor}
              onSave={saveStudentProfile}
            />
          )}
        </div>
        <FooterCredit />
      </main>
    </div>
  );
}

export default App;
