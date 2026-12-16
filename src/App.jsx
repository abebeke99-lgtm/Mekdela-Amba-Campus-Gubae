import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock3,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  School,
  Settings,
  ShieldCheck,
  UserRound,
  UserRoundPen,
  UsersRound,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import { passwordLengthError } from './utils/passwordValidation.js';

const EMPTY_FIELDS = {
  firstName: '',
  lastName: '',
  phoneNumber: '',
  departmentId: '',
  regionId: '',
  zoneId: '',
  woredaId: '',
};
const REGISTRATION_ERROR_KEYS = {
  firstName: ['firstName', 'first_name'],
  lastName: ['lastName', 'last_name'],
  phoneNumber: ['phoneNumber', 'phone_number'],
  departmentId: ['departmentId', 'department_id'],
  regionId: ['regionId', 'region_id'],
  zoneId: ['zoneId', 'zone_id'],
  woredaId: ['woredaId', 'woreda_id'],
};

const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'My Registration', icon: UserRoundPen },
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
  return !role || role === 'student';
}

function displayName(profile, fallback = '') {
  const firstName = profile?.firstName || '';
  const lastName = profile?.lastName || '';
  return [firstName, lastName].filter(Boolean).join(' ') || fallback;
}

function departmentName(profile) {
  return profile?.department?.name || profile?.departmentName || '—';
}

function locationName(profile, key) {
  return profile?.[key]?.name || profile?.[`${key}Name`] || '—';
}

function profileFields(profile) {
  return {
    firstName: profile?.firstName || '',
    lastName: profile?.lastName || '',
    phoneNumber: profile?.phoneNumber || '',
    departmentId: String(profile?.departmentId || profile?.department?.id || ''),
    regionId: String(profile?.regionId || profile?.region?.id || ''),
    zoneId: String(profile?.zoneId || profile?.zone?.id || ''),
    woredaId: String(profile?.woredaId || profile?.woreda?.id || ''),
  };
}

function displayStatus(status) {
  return String(status || 'Pending').replaceAll('_', ' ');
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(date);
}

function validPhone(value) {
  const normalized = value.trim();
  const digits = normalized.replace(/\D/g, '');
  return /^[+()\d.\-\s]+$/.test(normalized) && digits.length >= 7 && digits.length <= 15;
}

function registrationErrorsFrom(error) {
  const details = error.details?.fieldErrors || error.details?.errors || error.details;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return {};
  return Object.fromEntries(
    Object.entries(REGISTRATION_ERROR_KEYS).flatMap(([field, aliases]) => {
      const key = aliases.find((candidate) => Object.hasOwn(details, candidate));
      if (!key) return [];
      const value = Array.isArray(details[key]) ? details[key][0] : details[key];
      const message = typeof value === 'string' ? value : value?.message;
      return message ? [[field, message]] : [];
    }),
  );
}

function App() {
  const [session, setSession] = useState({ status: 'checking', student: null, error: '' });
  const [activePage, setActivePage] = useState('Dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [editingRegistration, setEditingRegistration] = useState(false);
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [regions, setRegions] = useState([]);
  const [zones, setZones] = useState([]);
  const [woredas, setWoredas] = useState([]);
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [accountUsername, setAccountUsername] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileRetry, setProfileRetry] = useState(0);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [loadingRegions, setLoadingRegions] = useState(false);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingWoredas, setLoadingWoredas] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [registrationErrors, setRegistrationErrors] = useState({});
  const [notice, setNotice] = useState(null);

  function handleStudentError(error) {
    if (error.name === 'AbortError') return;
    if (error.status === 401 || error.status === 403) {
      setProfile(null);
      setStats(null);
      setFields(EMPTY_FIELDS);
      setAccountUsername('');
      setEditingRegistration(false);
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
            setAccountUsername(student?.username || '');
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
    api.studentProfile(controller.signal)
      .then((payload) => {
        const nextProfile = resource(payload, 'profile');
        setProfile(nextProfile);
        if (nextProfile) {
          setFields(profileFields(nextProfile));
        }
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
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingDepartments(true);
    api.studentDepartments(controller.signal)
      .then(setDepartments)
      .catch((error) => {
        handleStudentError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDepartments(false);
      });
    return () => controller.abort();
  }, [session.status]);

  useEffect(() => {
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    api.studentDashboard(controller.signal)
      .then((payload) => setStats(payload?.statistics ?? payload?.stats ?? payload?.data ?? payload))
      .catch((error) => {
        handleStudentError(error);
      });
    return () => controller.abort();
  }, [session.status]);

  useEffect(() => {
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingRegions(true);
    api.studentRegions(controller.signal)
      .then(setRegions)
      .catch((error) => {
        handleStudentError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRegions(false);
      });
    return () => controller.abort();
  }, [session.status]);

  useEffect(() => {
    setZones([]);
    setWoredas([]);
    if (!fields.regionId || session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingZones(true);
    api.studentZones(fields.regionId, controller.signal)
      .then(setZones)
      .catch((error) => {
        handleStudentError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingZones(false);
      });
    return () => controller.abort();
  }, [fields.regionId, session.status]);

  useEffect(() => {
    setWoredas([]);
    if (!fields.zoneId || session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingWoredas(true);
    api.studentWoredas(fields.zoneId, controller.signal)
      .then(setWoredas)
      .catch((error) => {
        handleStudentError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingWoredas(false);
      });
    return () => controller.abort();
  }, [fields.zoneId, session.status]);

  async function saveAccount(event) {
    event.preventDefault();
    if (savingSettings) return;
    const username = accountUsername.trim();
    if (!username) {
      setNotice({ type: 'error', text: 'Enter a username for your student account.' });
      return;
    }
    setSavingSettings(true);
    setNotice(null);
    try {
      const refreshed = accountFrom(await api.updateStudentAccount({ username }));
      setSession((current) => ({ ...current, student: refreshed }));
      setAccountUsername(refreshed?.username || username);
      setNotice({ type: 'success', text: 'Your account information has been updated.' });
    } catch (error) {
      handleStudentError(error);
    } finally {
      setSavingSettings(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    if (changingPassword) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const currentPassword = String(formData.get('currentPassword') || '');
    const newPassword = String(formData.get('newPassword') || '');
    const currentPasswordError = passwordLengthError(currentPassword);
    const newPasswordError = passwordLengthError(newPassword);
    if (currentPasswordError || newPasswordError) {
      setNotice({ type: 'error', text: currentPasswordError ? `Current password: ${currentPasswordError}` : `New password: ${newPasswordError}` });
      return;
    }
    if (currentPassword === newPassword) {
      setNotice({ type: 'error', text: 'Choose a new password different from your current password.' });
      return;
    }
    setChangingPassword(true);
    setNotice(null);
    try {
      await api.changeStudentPassword({ currentPassword, newPassword });
      form.reset();
      setNotice({ type: 'success', text: 'Your password has been changed.' });
    } catch (error) {
      handleStudentError(error);
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.studentLogout();
      setSession({ status: 'signedOut', student: null, error: '' });
      setProfile(null);
      setStats(null);
      setFields(EMPTY_FIELDS);
      setAccountUsername('');
      setActivePage('Dashboard');
      setSidebarOpen(false);
    } catch (error) {
      handleStudentError(error);
    } finally {
      setLoggingOut(false);
    }
  }

  function changeField(name, value) {
    setFields((current) => ({ ...current, [name]: value }));
    setRegistrationErrors((current) => ({ ...current, [name]: '' }));
  }

  function changeLocation(name, value) {
    setFields((current) => ({
      ...current,
      [name]: value,
      ...(name === 'regionId' ? { zoneId: '', woredaId: '' } : {}),
      ...(name === 'zoneId' ? { woredaId: '' } : {}),
    }));
    setRegistrationErrors((current) => ({
      ...current,
      [name]: '',
      ...(name === 'regionId' ? { zoneId: '', woredaId: '' } : {}),
      ...(name === 'zoneId' ? { woredaId: '' } : {}),
    }));
  }

  async function saveRegistration(event) {
    event.preventDefault();
    if (saving) return;
    setNotice(null);
    if (!profile) {
      setNotice({ type: 'error', text: 'No existing registration was found for your account. Contact the registrar for assistance.' });
      setEditingRegistration(false);
      return;
    }
    const errors = {
      firstName: fields.firstName.trim() ? '' : 'First name is required.',
      lastName: fields.lastName.trim() ? '' : 'Last name is required.',
      phoneNumber: validPhone(fields.phoneNumber) ? '' : 'Enter a phone number containing 7 to 15 digits.',
      departmentId: departments.some((item) => String(item.id) === fields.departmentId) ? '' : 'Select a department.',
      regionId: regions.some((item) => String(item.id) === fields.regionId) ? '' : 'Select a region.',
      zoneId: zones.some((item) => String(item.id) === fields.zoneId) ? '' : 'Select a zone for this region.',
      woredaId: woredas.some((item) => String(item.id) === fields.woredaId) ? '' : 'Select a woreda for this zone.',
    };
    setRegistrationErrors(errors);
    if (Object.values(errors).some(Boolean)) {
      setNotice({ type: 'error', text: 'Review the highlighted fields and correct them before saving.' });
      return;
    }

    const values = {
      firstName: fields.firstName.trim(),
      lastName: fields.lastName.trim(),
      phoneNumber: fields.phoneNumber.trim(),
      departmentId: fields.departmentId,
      regionId: fields.regionId,
      zoneId: fields.zoneId,
      woredaId: fields.woredaId,
    };
    setSaving(true);
    try {
      const result = await api.updateStudentProfile(values);
      const savedProfile = resource(result, 'profile');
      if (!savedProfile) throw new Error('The server did not return the updated registration.');
      setProfile(savedProfile);
      setFields(profileFields(savedProfile));
      setEditingRegistration(false);
      setProfileError('');
      setRegistrationErrors({});
      setNotice({ type: 'success', text: 'Your registration information has been updated.' });
    } catch (error) {
      if (error.status === 409) {
        setRegistrationErrors((current) => ({ ...current, phoneNumber: 'This phone number is already in use.' }));
        setNotice({ type: 'error', text: 'That phone number is already associated with another student record. Choose a different number.' });
      } else if (error.status === 400) {
        const fieldErrors = registrationErrorsFrom(error);
        setRegistrationErrors((current) => ({ ...current, ...fieldErrors }));
        setNotice({ type: 'error', text: error.message });
      } else {
        handleStudentError(error);
      }
    } finally {
      setSaving(false);
    }
  }

  if (session.status === 'checking') {
    return <main className="loading-screen"><span className="loader" />Checking student session</main>;
  }

  if (session.status === 'forbidden') {
    return (
      <main className="login-screen">
        <section className="login-card">
          <div className="login-brand"><img src="/mkau-logo.webp" alt="Mekdela Amba Campus Gubae | መቅደላ አምባ ግቢ ጉባኤ logo" /><span><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Registration System</small></span></div>
          <h1>Access denied</h1>
          <p className="login-description" role="alert">{session.error}</p>
          <button className="secondary-button" onClick={handleLogout} disabled={loggingOut}>{loggingOut ? 'Signing out…' : 'Sign out'}</button>
        </section>
      </main>
    );
  }

  if (session.status === 'signedOut' || session.status === 'signingIn') {
    return <main className="loading-screen"><span className="loader" />Redirecting to sign in</main>;
  }

  const studentName = displayName(profile, session.student?.name || session.student?.fullName || session.student?.studentId || session.student?.email || '');
  const registeredCount = stats?.registeredStudents ?? stats?.registered ?? null;
  const pendingCount = stats?.pendingStudents ?? stats?.pending ?? null;
  const totalCount = stats?.totalStudents ?? stats?.total ?? null;
  const registrationStatus = profileError ? 'Unavailable' : profile?.registrationStatus || profile?.status || (profile ? 'Pending' : 'Not Registered');
  const normalizedStatus = String(registrationStatus).toLowerCase();
  const registered = normalizedStatus.includes('register')
    && !normalizedStatus.includes('not')
    && !normalizedStatus.includes('unregister');

  return (
    <div className={`app-shell ${sidebarOpen ? 'navigation-open' : ''}`}>
      {sidebarOpen && <button className="navigation-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className="sidebar" id="student-navigation">
        <a className="brand" href="#dashboard" onClick={(event) => { event.preventDefault(); setActivePage('Dashboard'); setSidebarOpen(false); }}>
          <span className="brand-mark"><GraduationCap size={26} /></span>
          <span className="brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Management System</small></span>
        </a>
        <p className="sidebar-caption">STUDENT PORTAL</p>
        <nav className="side-nav" aria-label="Student navigation">
          {NAV_ITEMS.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activePage === label ? 'active' : ''}`} aria-current={activePage === label ? 'page' : undefined} onClick={() => { setActivePage(label); setEditingRegistration(false); setNotice(null); setSidebarOpen(false); }}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
          <button className="nav-item logout-item" onClick={handleLogout} disabled={loggingOut}><LogOut size={19} /><span>{loggingOut ? 'Logging out…' : 'Logout'}</span></button>
        </nav>
        <div className="sidebar-footer"><ShieldCheck size={16} /><span>Secure student portal</span></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="menu-toggle" type="button" aria-label={sidebarOpen ? 'Close student navigation' : 'Open student navigation'} aria-controls="student-navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><Menu size={21} /></button>
          <div className="topbar-page-title"><span>Student portal</span><strong>{activePage}</strong></div>
          <div className="welcome-user"><span className="top-avatar"><UserRound size={20} /></span><span><strong>{studentName ? `Welcome, ${studentName}` : 'Welcome'}</strong><small>{session.student?.studentId || session.student?.email || ''}</small></span></div>
        </header>

        <div className="page-content">
          <section className="student-page-intro">
            <div><p>{activePage === 'Dashboard' ? 'YOUR UNIVERSITY PROFILE' : 'STUDENT PORTAL'}</p><h1>{activePage === 'Dashboard' ? 'Registration overview' : activePage}</h1><span>{activePage === 'Dashboard' ? 'Your registration status and account information at a glance.' : 'Manage your student information securely.'}</span></div>
            <span className="student-page-intro-icon"><GraduationCap size={23} /></span>
          </section>

          {notice && <div className={`notice ${notice.type}-notice`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{notice.text}</span><button aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={16} /></button></div>}

          {activePage === 'Dashboard' && (
            <div className="dashboard-layout">
              <section className="stats-grid" aria-label="Student statistics">
                <StatCard label="Total Students" value={totalCount} icon={UsersRound} tone="blue" />
                <StatCard label="Registered" value={registeredCount} icon={CheckCircle2} tone="green" />
                <StatCard label="Pending" value={pendingCount} icon={Clock3} tone="amber" />
              </section>

              <section className="panel status-panel">
                <header className="panel-heading"><CheckCircle2 size={20} /><h2>Registration Status</h2></header>
                {profileError ? (
                  <div className="status-message status-error">
                    <X size={25} />
                    <div><strong>Registration unavailable</strong><span>{profileError}</span><button className="secondary-button" onClick={() => setProfileRetry((attempt) => attempt + 1)}>Retry</button></div>
                  </div>
                ) : (
                  <div className={`status-message ${registered ? 'is-registered' : 'is-pending'}`}>
                    {registered ? <CheckCircle2 size={28} /> : <Clock3 size={28} />}
                    <div><strong>{displayStatus(registrationStatus)}</strong><span>{registered ? 'Your registration is complete.' : profile ? 'Your registration is awaiting completion or approval.' : 'No registration record was found. Contact the registrar for assistance.'}</span></div>
                  </div>
                )}
              </section>

              <section className="panel registration-meta">
                <header className="panel-heading"><School size={20} /><h2>Registration Details</h2></header>
                <div className="registration-meta-content">
                  <div><span>Registration date</span><strong>{formatDate(profile?.registrationDate || profile?.registeredAt || profile?.createdAt)}</strong></div>
                  <div><span>Student account</span><strong>{session.student?.studentId || session.student?.email || '—'}</strong></div>
                </div>
              </section>

            </div>
          )}

          {activePage === 'My Registration' && (
            <section className="panel registration-panel">
              <header className="panel-heading"><UserRoundPen size={20} /><h2>{editingRegistration ? 'Edit My Registration' : 'View My Registration'}</h2></header>
              {loadingProfile ? (
                <div className="registration-empty"><span className="loader" />Loading your registration…</div>
              ) : profileError ? (
                <div className="registration-empty error-state" role="alert">
                  <span>{profileError}</span>
                  <button className="secondary-button" onClick={() => setProfileRetry((attempt) => attempt + 1)}>Retry loading registration</button>
                </div>
              ) : !profile ? (
                <div className="registration-empty">No registration record was found for your student account. Contact the registrar for assistance.</div>
              ) : editingRegistration ? (
                <form className="registration-form" onSubmit={saveRegistration} noValidate>
                  <div className="form-grid">
                    <Field label="First Name" error={registrationErrors.firstName}><input autoComplete="given-name" maxLength="80" value={fields.firstName} onChange={(event) => changeField('firstName', event.target.value)} aria-invalid={Boolean(registrationErrors.firstName)} required /></Field>
                    <Field label="Last Name" error={registrationErrors.lastName}><input autoComplete="family-name" maxLength="80" value={fields.lastName} onChange={(event) => changeField('lastName', event.target.value)} aria-invalid={Boolean(registrationErrors.lastName)} required /></Field>
                    <Field label="Phone Number" error={registrationErrors.phoneNumber}><input type="tel" autoComplete="tel" inputMode="tel" maxLength="24" value={fields.phoneNumber} onChange={(event) => changeField('phoneNumber', event.target.value)} pattern="[+()0-9. -]{7,24}" title="Enter a phone number containing 7 to 15 digits." aria-invalid={Boolean(registrationErrors.phoneNumber)} required /></Field>
                    <Field label="Department" error={registrationErrors.departmentId}><SelectField value={fields.departmentId} onChange={(value) => changeField('departmentId', value)} disabled={loadingDepartments} placeholder={loadingDepartments ? 'Loading departments…' : 'Select Your Department'} items={departments} invalid={Boolean(registrationErrors.departmentId)} /></Field>
                    <Field label="Region" error={registrationErrors.regionId}><SelectField value={fields.regionId} onChange={(value) => changeLocation('regionId', value)} disabled={loadingRegions} placeholder={loadingRegions ? 'Loading regions…' : 'Select region'} items={regions} invalid={Boolean(registrationErrors.regionId)} /></Field>
                    <Field label="Zone" error={registrationErrors.zoneId}><SelectField value={fields.zoneId} onChange={(value) => changeLocation('zoneId', value)} disabled={!fields.regionId || loadingZones} placeholder={!fields.regionId ? 'Select a region first' : loadingZones ? 'Loading zones…' : 'Select zone'} items={zones} invalid={Boolean(registrationErrors.zoneId)} /></Field>
                    <Field label="Woreda" error={registrationErrors.woredaId}><SelectField value={fields.woredaId} onChange={(value) => changeField('woredaId', value)} disabled={!fields.zoneId || loadingWoredas} placeholder={!fields.zoneId ? 'Select a zone first' : loadingWoredas ? 'Loading woredas…' : 'Select woreda'} items={woredas} invalid={Boolean(registrationErrors.woredaId)} /></Field>
                  </div>
                  <div className="form-footer"><p>Update only your own registration. Registration status is managed by the university.</p><div className="registration-actions"><button className="secondary-button" type="button" onClick={() => { setFields(profileFields(profile)); setEditingRegistration(false); setNotice(null); }}>Cancel</button><button className="primary-button submit-button" type="submit" disabled={saving || loadingDepartments || loadingRegions || loadingZones || loadingWoredas}><CheckCircle2 size={17} />{saving ? 'Saving…' : 'Save Changes'}</button></div></div>
                </form>
              ) : (
                <div className="registration-view">
                  <div className="registration-view-grid">
                    <Detail label="First Name" value={profile.firstName} />
                    <Detail label="Last Name" value={profile.lastName} />
                    <Detail label="Phone Number" value={profile.phoneNumber} />
                    <Detail label="Department" value={departmentName(profile)} />
                    <Detail label="Region" value={locationName(profile, 'region')} />
                    <Detail label="Zone" value={locationName(profile, 'zone')} />
                    <Detail label="Woreda" value={locationName(profile, 'woreda')} />
                  </div>
                  <div className="registration-view-footer"><button className="primary-button" onClick={() => { setFields(profileFields(profile)); setRegistrationErrors({}); setEditingRegistration(true); setNotice(null); }}><UserRoundPen size={16} />Edit My Registration</button></div>
                </div>
              )}
            </section>
          )}

          {activePage === 'Settings' && (
            <section className="panel settings-panel">
              <header className="panel-heading"><Settings size={20} /><h2>Settings</h2></header>
              <div className="settings-content">
                <section className="settings-section">
                  <h3>Account information</h3>
                  <p>Update the username associated with your signed-in account.</p>
                  <form className="settings-form" onSubmit={saveAccount}>
                    <label className="form-field"><span>Username<b aria-hidden="true">*</b></span><input type="text" autoComplete="username" maxLength={80} value={accountUsername} onChange={(event) => setAccountUsername(event.target.value)} required /></label>
                    <div className="settings-form-actions">
                      <button className="primary-button" type="submit" disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save account information'}</button>
                      <button className="secondary-button" type="button" onClick={() => { setAccountUsername(session.student?.username || ''); setNotice(null); }} disabled={savingSettings}>Cancel</button>
                    </div>
                  </form>
                </section>
                <section className="settings-section">
                  <h3>Change password</h3>
                  <p>Choose a password between 4 and 8 characters.</p>
                  <form className="settings-form" onSubmit={changePassword}>
                    <label className="form-field"><span>Current password<b aria-hidden="true">*</b></span><input name="currentPassword" type="password" autoComplete="current-password" minLength={4} maxLength={8} required /></label>
                    <label className="form-field"><span>New password<b aria-hidden="true">*</b></span><input name="newPassword" type="password" autoComplete="new-password" minLength={4} maxLength={8} required /></label>
                    <div className="settings-form-actions">
                      <button className="primary-button" type="submit" disabled={changingPassword}>{changingPassword ? 'Updating…' : 'Change password'}</button>
                      <button className="secondary-button" type="button" onClick={(event) => { event.currentTarget.form.reset(); setNotice(null); }} disabled={changingPassword}>Cancel</button>
                    </div>
                  </form>
                </section>
                <section className="settings-section account-settings">
                  <h3>Account settings</h3>
                  <p>Mekdela Amba Campus Gubae · መቅደላ አምባ ግቢ ጉባኤ · {departmentName(profile)}</p>
                  <button className="secondary-button" onClick={() => setActivePage('My Registration')}><UserRoundPen size={16} />Update student information</button>
                </section>
              </div>
            </section>
          )}

          <footer className="page-footer">MEKDELA AMBA UNIVERSITY <span>·</span> STUDENT REGISTRATION SYSTEM</footer>
        </div>
      </main>
    </div>
  );
}

function StatCard({ label, value, icon: Icon, tone }) {
  return <article className={`stat-card ${tone}`}><Icon size={30} /><div><span>{label}</span><strong>{value == null ? '—' : Number(value).toLocaleString()}</strong></div></article>;
}

function Field({ label, error, children }) {
  const errorId = `field-error-${label.toLowerCase().replaceAll(' ', '-')}`;
  const control = error ? React.cloneElement(children, { 'aria-describedby': errorId }) : children;
  return <label className={`form-field ${error ? 'has-error' : ''}`}><span>{label}<b aria-hidden="true">*</b></span>{control}{error && <small id={errorId} className="field-error">{error}</small>}</label>;
}

function Detail({ label, value }) {
  return <div className="registration-detail"><span>{label}</span><strong>{value || '—'}</strong></div>;
}

function SelectField({ value, onChange, disabled, placeholder, items, invalid = false, ...accessibility }) {
  return (
    <span className="select-control">
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-invalid={invalid} required {...accessibility}>
        <option value="">{placeholder}</option>
        {items.map((item) => <option key={item.id} value={item.id} disabled={item.isActive === false && String(item.id) !== String(value)}>{item.name}{item.isActive === false ? ' (Inactive)' : ''}</option>)}
      </select>
      <ChevronDown size={16} />
    </span>
  );
}

export default App;
