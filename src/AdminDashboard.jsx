import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Eye,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import { downloadStudentReport, downloadStudentsDocx } from './utils/downloads.js';
import AdminUserManagement from './AdminUserManagement.jsx';
import AdminSettings from './AdminSettings.jsx';
import { notifyDepartmentsUpdated } from './services/departmentEvents.js';
import './admin.css';

const PAGE_SIZE = 5;
const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Contact Messages', icon: Mail },
  { label: 'Department Management', icon: Building2, group: 'REFERENCE DATA' },
  { label: 'User Management', icon: Users },
  { label: 'Student Information', icon: GraduationCap },
  { label: 'Settings', icon: Settings },
  { label: 'Logout', icon: LogOut },
];

function studentField(student, key) {
  return student?.[key]?.name || student?.[`${key}Name`] || '-';
}

function departmentName(student) {
  return student?.department?.name || student?.departmentName || '-';
}

function isRegistered(status) {
  const value = String(status || '').toLowerCase().replaceAll('_', ' ');
  return value.trim() === 'active' || (/\bregistered\b/.test(value) && !/\bnot registered\b|\bunregistered\b/.test(value));
}

function adminName(user) {
  return user?.name || user?.fullName || user?.email || 'Administrator';
}

function adminFrom(payload) {
  if (payload && Object.hasOwn(payload, 'user')) return payload.user;
  return payload?.user || payload?.admin || payload?.data?.user || payload;
}

function hasAdminRole(user) {
  return ['admin', 'administrator'].includes(String(user?.role || '').toLowerCase());
}

function adminInitials(user) {
  return adminName(user).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function formatContactDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function formatStudentDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function validateStudentFields(values) {
  const firstName = String(values.firstName || '').trim();
  const lastName = String(values.lastName || '').trim();
  const phoneNumber = String(values.phoneNumber || '').trim();
  const namePattern = /^[\p{L}\p{M}][\p{L}\p{M}\s.'-]{0,79}$/u;
  const errors = {};
  if (!namePattern.test(firstName)) errors.firstName = firstName ? 'Enter a valid first name.' : 'First name is required.';
  if (!namePattern.test(lastName)) errors.lastName = lastName ? 'Enter a valid last name.' : 'Last name is required.';
  const phoneDigits = phoneNumber.replace(/\D/g, '').length;
  if (!/^[+()\d.\-\s]{7,30}$/.test(phoneNumber) || phoneDigits < 7 || phoneDigits > 15) errors.phoneNumber = 'Enter a phone number containing 7 to 15 digits.';
  for (const field of ['departmentId', 'regionId', 'zoneId', 'woredaId']) {
    if (!String(values[field] || '').trim()) errors[field] = `Select a ${field.replace('Id', '').toLowerCase()}.`;
  }
  return errors;
}

function validateStudent(values) {
  return Object.values(validateStudentFields(values))[0] || '';
}

function AppNotice({ notice, onDismiss }) {
  if (!notice) return null;
  return <div className={`admin-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{notice.text}</span><button aria-label="Dismiss message" onClick={onDismiss}><X size={15} /></button></div>;
}

export default function AdminDashboard() {
  const [session, setSession] = useState({ status: 'checking', user: null, error: '' });
  const [activePage, setActivePage] = useState('Dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [regions, setRegions] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [studentSortBy, setStudentSortBy] = useState('registrationDate');
  const [studentSortOrder, setStudentSortOrder] = useState('desc');
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [statistics, setStatistics] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState('');
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [departmentManagementError, setDepartmentManagementError] = useState('');
  const [departmentRefreshKey, setDepartmentRefreshKey] = useState(0);
  const [savingStudent, setSavingStudent] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [exporting, setExporting] = useState('');
  const [connection, setConnection] = useState('checking');
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [contactMessages, setContactMessages] = useState([]);
  const [contactMessagesTotal, setContactMessagesTotal] = useState(0);
  const [contactMessagesPage, setContactMessagesPage] = useState(1);
  const [contactMessagesRetry, setContactMessagesRetry] = useState(0);
  const [loadingContactMessages, setLoadingContactMessages] = useState(false);
  const [contactMessagesError, setContactMessagesError] = useState('');

  function reportError(error) {
    setConnection(error.status === 0 || error.status >= 500 ? 'issue' : 'connected');
    if (error.status === 401) {
      setSession({ status: 'signedOut', user: null, error: 'Your administrator session has expired. Sign in again.' });
      return;
    }
    const message = error.status === 409
      ? 'That phone number is already associated with another student record. Choose a different number.'
      : error.status === 403
        ? 'Your account is not authorized to perform this action.'
        : error.status === 404
          ? 'The requested record could not be found. Refresh the student list and try again.'
          : error.message;
    setNotice({ type: 'error', text: message });
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    api.currentUser(controller.signal)
      .then((payload) => {
        if (!active) return;
        const user = adminFrom(payload);
        setSession(!user
          ? { status: 'signedOut', user: null, error: '' }
          : hasAdminRole(user)
          ? { status: 'authenticated', user, error: '' }
          : { status: 'forbidden', user: null, error: 'This account is not authorized to access the administrator portal.' });
      })
      .catch((error) => {
        if (active && error.name !== 'AbortError') {
          setSession({
            status: error.status === 403 ? 'forbidden' : 'signedOut',
            user: null,
            error: error.status === 401 ? '' : error.status === 403 ? 'This account is not authorized to access the administrator portal.' : error.message,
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
    setLoadingDepartments(true);
    setDepartmentManagementError('');
    Promise.allSettled([
      api.departments(controller.signal),
      api.regions(controller.signal),
    ])
      .then(([managementResult, regionsResult]) => {
        if (controller.signal.aborted) return;
        if (managementResult.status === 'fulfilled') {
          setDepartments(managementResult.value);
        } else {
          setDepartmentManagementError(managementResult.reason.message);
          reportError(managementResult.reason);
        }
        if (regionsResult.status === 'fulfilled') {
          setRegions(regionsResult.value);
        } else {
          reportError(regionsResult.reason);
        }
        if ([managementResult, regionsResult].every((result) => result.status === 'fulfilled')) {
          setConnection('connected');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDepartments(false);
        }
      });
    return () => controller.abort();
  }, [session.status, departmentRefreshKey]);

  useEffect(() => {
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    api.dashboardStatistics(controller.signal)
      .then((payload) => {
        setStatistics(payload?.statistics || payload?.stats || payload?.data?.statistics || payload?.data?.stats || payload?.data || payload);
        setConnection('connected');
      })
      .catch((error) => { if (error.name !== 'AbortError') reportError(error); });
    return () => controller.abort();
  }, [session.status, refreshKey]);

  useEffect(() => {
    if (session.status !== 'authenticated' || activePage !== 'Dashboard') return undefined;
    const controller = new AbortController();
    setLoadingAnalytics(true);
    setAnalyticsError('');
    api.dashboardAnalytics(controller.signal)
      .then((payload) => {
        setAnalytics(payload?.analytics || payload?.data?.analytics || null);
        setConnection('connected');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setAnalyticsError(error.message);
          reportError(error);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingAnalytics(false); });
    return () => controller.abort();
  }, [session.status, activePage, refreshKey]);

  useEffect(() => {
    if (session.status !== 'authenticated' || activePage !== 'Student Information') return undefined;
    const controller = new AbortController();
    setLoadingStudents(true);
    setStudentsError('');
    const timer = window.setTimeout(() => {
      api.students({
        departmentId,
        search,
        page,
        pageSize: PAGE_SIZE,
        sortBy: studentSortBy,
        sortOrder: studentSortOrder,
        signal: controller.signal,
      })
        .then((result) => {
          setStudents(result.items);
          setTotal(result.total);
          setConnection('connected');
        })
        .catch((error) => {
          if (error.name !== 'AbortError') {
            setStudentsError(error.message);
            reportError(error);
          }
        })
        .finally(() => { if (!controller.signal.aborted) setLoadingStudents(false); });
    }, 160);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [session.status, activePage, departmentId, search, page, studentSortBy, studentSortOrder, refreshKey]);

  useEffect(() => {
    if (session.status !== 'authenticated' || activePage !== 'Contact Messages') return undefined;
    const controller = new AbortController();
    setLoadingContactMessages(true);
    setContactMessagesError('');
    api.contactMessages({ page: contactMessagesPage, signal: controller.signal })
      .then((result) => {
        setContactMessages(result.items);
        setContactMessagesTotal(result.total);
        setConnection('connected');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setContactMessagesError(error.message);
          reportError(error);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingContactMessages(false); });
    return () => controller.abort();
  }, [session.status, activePage, contactMessagesPage, contactMessagesRetry]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const contactMessagesPageCount = Math.max(1, Math.ceil(contactMessagesTotal / 20));
  const selectedDepartment = useMemo(
    () => departments.find((department) => String(department.id) === departmentId)?.name || '',
    [departments, departmentId],
  );
  const displayStart = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const displayEnd = Math.min(page * PAGE_SIZE, total);
  const noticeDisplayedInline = notice?.type === 'error' && (
    (activePage === 'Student Information' && notice.text === studentsError)
    || (activePage === 'Dashboard' && notice.text === analyticsError)
    || (activePage === 'Contact Messages' && notice.text === contactMessagesError)
    || (activePage === 'Department Management' && notice.text === departmentManagementError)
  );
  const today = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date());

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.logout();
      setSession({ status: 'signedOut', user: null, error: '' });
      setActivePage('Dashboard');
      setSidebarOpen(false);
    } catch (error) {
      reportError(error);
    } finally {
      setLoggingOut(false);
    }
  }

  async function exportRecords(kind) {
    if (exporting) return;
    setExporting(kind);
    setNotice(null);
    try {
      const records = await api.allStudents({
        departmentId,
        search,
        sortBy: studentSortBy,
        sortOrder: studentSortOrder,
      });
      if (!records.length) {
        setNotice({ type: 'info', text: 'There are no student records to include in this download.' });
      } else if (kind === 'word') {
        await downloadStudentsDocx(records, selectedDepartment);
        setNotice({ type: 'success', text: `${records.length} student records exported to Word.` });
      } else {
        downloadStudentReport(records, selectedDepartment);
        setNotice({ type: 'success', text: 'Student report downloaded.' });
      }
    } catch (error) {
      reportError(error);
    } finally {
      setExporting('');
    }
  }

  async function saveStudent(id, values) {
    if (savingStudent) return;
    const message = validateStudent(values);
    if (message) {
      setNotice({ type: 'error', text: message });
      return;
    }
    setSavingStudent(true);
    try {
      await api.updateStudent(id, { ...values, firstName: values.firstName.trim(), lastName: values.lastName.trim(), phoneNumber: values.phoneNumber.trim() });
      setModal(null);
      setNotice({ type: 'success', text: 'Student record updated.' });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      reportError(error);
    } finally {
      setSavingStudent(false);
    }
  }

  async function createStudent(values) {
    if (savingStudent) return;
    const message = validateStudent({
      ...values,
      regionId: values.regionName,
      zoneId: values.zoneName,
      woredaId: values.woredaName,
    });
    if (message) {
      setNotice({ type: 'error', text: message });
      return;
    }
    if (String(values.password || '').length < 4 || String(values.password || '').length > 8) {
      setNotice({ type: 'error', text: 'Password must be 4 to 8 characters.' });
      return;
    }
    setSavingStudent(true);
    try {
      await api.createStudent({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phoneNumber: values.phoneNumber.trim(),
        departmentId: values.departmentId,
        regionName: values.regionName.trim(),
        zoneName: values.zoneName.trim(),
        woredaName: values.woredaName.trim(),
        password: values.password,
      });
      setModal(null);
      setNotice({ type: 'success', text: 'Student account created.' });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      reportError(error);
    } finally {
      setSavingStudent(false);
    }
  }

  async function deleteStudent(student) {
    if (deletingStudentId !== null) return;
    if (!window.confirm(`Delete ${student.firstName} ${student.lastName}'s student record? This cannot be undone.`)) return;
    setDeletingStudentId(student.id);
    try {
      await api.deleteStudent(student.id);
      setNotice({ type: 'success', text: 'Student record deleted.' });
      if (students.length === 1 && page > 1) setPage((value) => value - 1);
      else setRefreshKey((key) => key + 1);
    } catch (error) {
      reportError(error);
    } finally {
      setDeletingStudentId(null);
    }
  }

  async function loadStudentDetails(studentId) {
    setModal({ type: 'view', studentId, student: null, loading: true, error: '' });
    try {
      const { student: record } = await api.adminStudent(studentId);
      setModal((current) => current?.type === 'view' && current.studentId === studentId
        ? { ...current, student: record, loading: false, error: '' }
        : current);
    } catch (error) {
      reportError(error);
      setModal((current) => current?.type === 'view' && current.studentId === studentId
        ? { ...current, loading: false, error: error.message || 'Unable to load this student record.' }
        : current);
    }
  }

  function sortStudentsBy(field) {
    if (studentSortBy === field) {
      setStudentSortOrder((order) => order === 'asc' ? 'desc' : 'asc');
    } else {
      setStudentSortBy(field);
      setStudentSortOrder(field === 'registrationDate' ? 'desc' : 'asc');
    }
    setPage(1);
  }

  if (session.status === 'checking') return <main className="admin-checking"><span className="admin-spinner" />Checking administrator session</main>;
  if (session.status === 'forbidden') {
    return <main className="admin-login"><section className="admin-login-panel"><div className="admin-login-mark"><GraduationCap size={24} /></div><p className="admin-eyebrow">MEKDELA AMBA UNIVERSITY</p><h1>Access denied</h1><p className="admin-login-subtitle" role="alert">{session.error}</p><button className="admin-secondary" onClick={logout} disabled={loggingOut}>{loggingOut ? 'Signing out...' : 'Sign out'}</button></section></main>;
  }
  if (session.status === 'signedOut' || session.status === 'signingIn') return <main className="admin-checking"><span className="admin-spinner" />Redirecting to sign in</main>;

  const user = session.user;
  const dashboard = activePage === 'Dashboard';
  const showTable = dashboard || activePage === 'Student Information';
  const totalStudents = statistics?.totalStudents ?? statistics?.total ?? '-';
  const newStudents = statistics?.newStudents ?? statistics?.newRegistrations ?? '-';
  const totalDepartments = statistics?.totalDepartments ?? departments.length;
  const activeDepartmentCount = statistics?.activeDepartments ?? departments.filter((item) => item.isActive).length;
  const inactiveDepartmentCount = statistics?.inactiveDepartments ?? departments.filter((item) => !item.isActive).length;
  const registrationRate = statistics?.registrationRate;
  const firstVisiblePage = Math.max(1, Math.min(page - 2, pageCount - 4));
  const visiblePages = Array.from({ length: Math.min(pageCount, 5) }, (_, index) => firstVisiblePage + index);
  const hasMorePages = pageCount > 5 && visiblePages.at(-1) < pageCount;
  return (
    <div className={`admin-shell ${sidebarOpen ? 'navigation-open' : ''}`}>
      {sidebarOpen && <button className="admin-navigation-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className="admin-sidebar" id="admin-navigation">
        <div className="admin-sidebar-brand"><span className="admin-logo-mark"><GraduationCap size={28} /></span><span className="admin-brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Management System</small></span></div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {NAV_ITEMS.map(({ label, icon: Icon, group }) => <React.Fragment key={label}>{group && <span className="admin-nav-group">{group}</span>}<button className={`admin-nav-item ${activePage === label ? 'active' : ''} ${label === 'Logout' ? 'logout' : ''}`} aria-current={activePage === label ? 'page' : undefined} disabled={label === 'Logout' && loggingOut} onClick={() => label === 'Logout' ? logout() : (setActivePage(label), setNotice(null), setSidebarOpen(false))}><Icon size={19} /><span>{label === 'Logout' && loggingOut ? 'Logging out…' : label}</span>{activePage === label && <i />}</button></React.Fragment>)}
        </nav>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button className="admin-menu-toggle" type="button" aria-label={sidebarOpen ? 'Close admin navigation' : 'Open admin navigation'} aria-controls="admin-navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><Menu size={21} /></button>
          <div className="admin-header-title"><span>Student Management System</span><strong>{activePage === 'Dashboard' ? 'Dashboard' : activePage}</strong></div>
          <div className="admin-user-menu" aria-label="Signed-in administrator">
            <span className="admin-top-avatar">{adminInitials(user)}</span>
            <span><strong>{user?.name || user?.fullName || user?.email || 'Administrator'}</strong><small>{user?.email || 'Administrator account'}</small></span>
          </div>
        </header>
        {!showTable && notice && !noticeDisplayedInline && <div className="admin-page-content"><AppNotice notice={notice} onDismiss={() => setNotice(null)} /></div>}

        {showTable && <div className="admin-page-content">
          {dashboard && <section className="admin-page-intro"><div><p>OVERVIEW</p><h1>Welcome{user?.name ? `, ${user.name}` : ''}</h1><span>Manage student registrations and university records.</span></div></section>}

          {dashboard && <section className="admin-statistics" aria-label="Dashboard statistics"><StatCard label="Total Students" value={totalStudents} icon={Users} tone="blue" /><StatCard label="New Students" value={newStudents} icon={UserPlus} tone="green" /><StatCard label="Departments" value={totalDepartments} icon={GraduationCap} tone="orange" /><StatCard label="Registration Rate" value={registrationRate == null ? '-' : `${registrationRate}%`} icon={BarChart3} tone="navy" /></section>}

          {!noticeDisplayedInline && <AppNotice notice={notice} onDismiss={() => setNotice(null)} />}
          {!dashboard && <div className="admin-workspace table-only">
            <section className="admin-table-section">
              <div className="admin-toolbar"><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search students..." aria-label="Search student records" /></label><label className="admin-department-filter"><span>Department</span><Select value={departmentId} onChange={(value) => { setDepartmentId(value); setPage(1); }} items={departments} placeholder="All Departments" disabled={loadingDepartments} includeAll allowInactive /></label><div className="admin-download-actions"><button className="admin-word-button" onClick={() => exportRecords('word')} disabled={Boolean(exporting)}><FileText size={16} />{exporting === 'word' ? 'Preparing...' : 'Export to Word'}</button><button className="admin-report-button" onClick={() => exportRecords('report')} disabled={Boolean(exporting)}><ArrowDownToLine size={16} />{exporting === 'report' ? 'Preparing...' : 'Download Report'}</button></div><span className="admin-date"><CalendarDays size={15} />Today: {today}</span></div>
              {studentsError && <div className="admin-student-data-error" role="alert"><span>{studentsError}</span><button className="admin-secondary" type="button" onClick={() => setRefreshKey((key) => key + 1)}>Retry</button></div>}
              {loadingStudents && students.length > 0 && <p className="admin-student-loading" role="status"><span className="admin-spinner small" />Loading student records…</p>}
              <div className="admin-table-scroll"><table className="admin-student-table"><thead><tr>
                <th>No.</th>
                {[
                  ['First Name', 'firstName'],
                  ['Last Name', 'lastName'],
                  ['Phone Number', 'phoneNumber'],
                  ['Department', 'department'],
                  ['Region', null],
                  ['Zone', null],
                  ['Woreda', null],
                  ['Registration Date', 'registrationDate'],
                  ['Status', 'status'],
                ].map(([label, field]) => <th key={label} aria-sort={field && studentSortBy === field ? (studentSortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {field
                    ? <button className="admin-sort-button" type="button" onClick={() => sortStudentsBy(field)} aria-label={`Sort by ${label}${studentSortBy === field ? `, ${studentSortOrder === 'asc' ? 'ascending' : 'descending'}` : ''}`}>{label}<span aria-hidden="true">{studentSortBy === field ? (studentSortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button>
                    : label}
                </th>)}
                <th>Actions</th>
              </tr></thead><tbody>
                {loadingStudents && students.length === 0 && <tr><td className="admin-table-message" colSpan="11"><span className="admin-spinner small" />Loading student records...</td></tr>}
                {!loadingStudents && studentsError && students.length === 0 && <tr><td className="admin-table-message" colSpan="11">Student records are unavailable. Use Retry above.</td></tr>}
                {!loadingStudents && !studentsError && students.length === 0 && <tr><td className="admin-empty" colSpan="11"><strong>No registered students found</strong><span>Change the search or department filter, or register a student.</span></td></tr>}
                {students.map((student, index) => <tr key={student.id}><td>{(page - 1) * PAGE_SIZE + index + 1}</td><td className="admin-student-name">{student.firstName || '-'}</td><td>{student.lastName || '-'}</td><td>{student.phoneNumber || '-'}</td><td>{departmentName(student)}</td><td>{studentField(student, 'region')}</td><td>{studentField(student, 'zone')}</td><td>{studentField(student, 'woreda')}</td><td><time dateTime={student.registrationDate}>{formatStudentDate(student.registrationDate)}</time></td><td><span className={`admin-status ${isRegistered(student.registrationStatus) ? 'registered' : ''}`}><i />{String(student.registrationStatus || 'Pending').replaceAll('_', ' ')}</span></td><td><div className="admin-row-actions"><button title="View student" aria-label={`View ${student.firstName} ${student.lastName}`} onClick={() => loadStudentDetails(student.id)}><Eye size={15} /></button><button title="Edit student" aria-label={`Edit ${student.firstName} ${student.lastName}`} onClick={() => setModal({ type: 'edit', student })}><Pencil size={15} /></button><button className="delete" title="Delete student" aria-label={`Delete ${student.firstName} ${student.lastName}`} onClick={() => deleteStudent(student)} disabled={deletingStudentId !== null}><Trash2 size={15} /></button></div></td></tr>)}
              </tbody></table></div>
              <footer className="admin-table-footer"><span>Showing <strong>{displayStart} to {displayEnd}</strong> of <strong>{total}</strong> students</span><div><button aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loadingStudents}><ArrowLeft size={15} />Previous</button>{visiblePages.map((number) => <button key={number} className={number === page ? 'current' : ''} onClick={() => setPage(number)} disabled={loadingStudents}>{number}</button>)}{hasMorePages && <><span>...</span><button onClick={() => setPage(pageCount)} disabled={loadingStudents}>{pageCount}</button></>}<button aria-label="Next page" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount || loadingStudents}>Next<ArrowRight size={15} /></button></div></footer>
            </section>
          </div>}

          {dashboard && <DashboardAnalytics
            analytics={analytics}
            loading={loadingAnalytics}
            error={analyticsError}
            onRetry={() => setRefreshKey((key) => key + 1)}
          />}

          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>System Status: {connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...'}</span><span className="admin-session-status"><ShieldCheck size={17} />Administrator session secured</span></footer>
        </div>}

        {activePage === 'Department Management' && <div className="admin-page-content">
          <DepartmentManagement
            departments={departments}
            loading={loadingDepartments}
            error={departmentManagementError}
            onRetry={() => setDepartmentRefreshKey((key) => key + 1)}
            onRefresh={() => {
              setDepartmentRefreshKey((key) => key + 1);
              setRefreshKey((key) => key + 1);
            }}
          />
          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>System Status: {connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...'}</span><span className="admin-session-status"><ShieldCheck size={17} />Administrator session secured</span></footer>
        </div>}

        {activePage === 'Contact Messages' && <div className="admin-page-content admin-simple-page">
          <section className="admin-page-heading"><div><p className="admin-eyebrow">WORKSPACE | INBOX</p><h1>Contact Messages</h1><p>Messages submitted through the public contact form.</p></div><button className="admin-secondary" onClick={() => setActivePage('Dashboard')}>Back to Dashboard</button></section>
          {contactMessagesError && <div className="admin-analytics-error" role="alert"><span>{contactMessagesError}</span><button className="admin-secondary" onClick={() => setContactMessagesRetry((key) => key + 1)}>Retry</button></div>}
          {loadingContactMessages && contactMessages.length === 0
            ? <p className="admin-analytics-message"><span className="admin-spinner small" /> Loading contact messages…</p>
            : contactMessages.length === 0
              ? !contactMessagesError && <section className="admin-contact-empty">No contact messages have been received.</section>
              : <div className="admin-contact-list">{contactMessages.map((item) => <article className="admin-contact-message" key={item.id}>
                <header><div><h2>{item.subject}</h2><p>{item.fullName} <span>·</span> {item.email}</p></div><time>{formatContactDate(item.submittedAt)}</time></header>
                <p className="admin-contact-message-body">{item.message}</p>
              </article>)}</div>}
          {contactMessagesTotal > 20 && <footer className="admin-table-footer"><span>Showing <strong>{(contactMessagesPage - 1) * 20 + 1} to {Math.min(contactMessagesPage * 20, contactMessagesTotal)}</strong> of <strong>{contactMessagesTotal}</strong> messages</span><div><button onClick={() => setContactMessagesPage((value) => Math.max(1, value - 1))} disabled={contactMessagesPage <= 1 || loadingContactMessages}><ArrowLeft size={15} />Previous</button><button onClick={() => setContactMessagesPage((value) => Math.min(contactMessagesPageCount, value + 1))} disabled={contactMessagesPage >= contactMessagesPageCount || loadingContactMessages}>Next<ArrowRight size={15} /></button></div></footer>}
        </div>}

        {activePage === 'User Management' && <AdminUserManagement
          departments={departments}
          refreshKey={refreshKey}
          onAddStudent={() => setModal({ type: 'create', student: {} })}
          onEditStudent={(student) => setModal({ type: 'edit', student })}
          onDataChanged={() => setRefreshKey((key) => key + 1)}
        />}

        {activePage === 'Settings' && <AdminSettings
          user={user}
          authenticated={session.status === 'authenticated'}
          onUserUpdated={(updatedUser) => setSession((current) => ({
            ...current,
            user: { ...current.user, ...updatedUser },
          }))}
        />}
      </main>

      {modal && <StudentModal key={`${modal.type}-${modal.student?.id || modal.studentId || 'new'}`} modal={modal} departments={departments} regions={regions} saving={savingStudent} onClose={() => { if (!savingStudent) setModal(null); }} onSave={saveStudent} onCreate={createStudent} onError={reportError} onLoadStudent={loadStudentDetails} />}
    </div>
  );
}

function StatCard({ label, value, icon: Icon, tone }) {
  return <article className={`admin-stat-card ${tone}`}><span><Icon size={27} /></span><div><strong>{typeof value === 'number' ? value.toLocaleString() : value}</strong><small>{label}</small></div></article>;
}

function DashboardAnalytics({ analytics, loading, error, onRetry }) {
  const departmentStatistics = analytics?.departmentStatistics || [];
  const regionStatistics = analytics?.regionStatistics || [];
  const recentRegistrations = analytics?.recentRegistrations || [];
  const registrationTrends = analytics?.registrationTrends || [];
  const maxDepartmentCount = Math.max(1, ...departmentStatistics.map((item) => item.studentCount));
  const maxRegionCount = Math.max(1, ...regionStatistics.map((item) => item.studentCount));
  const maxTrendCount = Math.max(0, ...registrationTrends.map((item) => item.registrations));

  function renderDistribution(items, maxCount) {
    if (loading) return <p className="admin-analytics-message">Loading statistics...</p>;
    if (!items.length) return <p className="admin-analytics-message">No records available.</p>;
    return <ul className="admin-analytics-list">{items.map((item) => (
      <li key={item.id}>
        <span className="admin-analytics-label" title={item.name}>{item.name}</span>
        <span className="admin-analytics-meter" aria-hidden="true"><i style={{ width: `${(item.studentCount / maxCount) * 100}%` }} /></span>
        <strong>{Number(item.studentCount).toLocaleString()}</strong>
      </li>
    ))}</ul>;
  }

  return (
    <section className="admin-analytics" aria-label="Registration analytics">
      {error && <div className="admin-analytics-error" role="alert">{error}<button className="admin-secondary" onClick={onRetry}>Retry</button></div>}
      <AnalyticsPanel title="Department Statistics" subtitle="Registered students by department">
        {renderDistribution(departmentStatistics, maxDepartmentCount)}
      </AnalyticsPanel>
      <AnalyticsPanel title="Region Statistics" subtitle="Registered students by region">
        {renderDistribution(regionStatistics, maxRegionCount)}
      </AnalyticsPanel>
      <AnalyticsPanel title="Registration Trends" subtitle="Monthly registrations over the past 12 months">
        {loading
          ? <p className="admin-analytics-message">Loading trends...</p>
          : registrationTrends.length
            ? <div className="admin-trend-chart" role="img" aria-label="Monthly student registrations for the past 12 months">
              {registrationTrends.map((item) => {
                const date = new Date(`${item.month}-01T00:00:00`);
                const height = maxTrendCount ? Math.max(item.registrations ? 8 : 0, (item.registrations / maxTrendCount) * 100) : 0;
                return <div key={item.month} title={`${date.toLocaleDateString('en', { month: 'long', year: 'numeric' })}: ${item.registrations} registrations`}>
                  <span><i style={{ height: `${height}%` }} /></span>
                  <small>{date.toLocaleDateString('en', { month: 'short' })}</small>
                </div>;
              })}
            </div>
            : <p className="admin-analytics-message">No registration history available.</p>}
      </AnalyticsPanel>
      <AnalyticsPanel title="Recent Registrations" subtitle="Latest student records">
        {loading
          ? <p className="admin-analytics-message">Loading recent registrations...</p>
          : recentRegistrations.length
            ? <ul className="admin-recent-list">{recentRegistrations.map((student) => (
              <li key={student.id}>
                <span className="admin-recent-avatar"><GraduationCap size={16} /></span>
                <span className="admin-recent-details"><strong>{student.firstName} {student.lastName}</strong><small>{student.departmentName} · {student.registrationStatus}</small></span>
                <time dateTime={student.registeredAt}>{new Date(student.registeredAt).toLocaleDateString()}</time>
              </li>
            ))}</ul>
            : <p className="admin-analytics-message">No recent registrations.</p>}
      </AnalyticsPanel>
    </section>
  );
}

function AnalyticsPanel({ title, subtitle, children }) {
  return <article className="admin-analytics-panel">
    <header><div><h2>{title}</h2><p>{subtitle}</p></div></header>
    {children}
  </article>;
}

function DepartmentManagement({
  departments,
  loading,
  error,
  onRetry,
  onRefresh,
}) {
  const [name, setName] = useState('');
  const [newStatus, setNewStatus] = useState('active');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [editingName, setEditingName] = useState('');
  const [editingStatus, setEditingStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const pageSize = 8;
  const activeDepartments = departments.filter((department) => department.isActive).length;
  const inactiveDepartments = departments.length - activeDepartments;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredDepartments = departments.filter((department) => (
    (!normalizedSearch || department.name.toLocaleLowerCase().includes(normalizedSearch))
    && (statusFilter === 'all' || department.isActive === (statusFilter === 'active'))
  ));
  const pageCount = Math.max(1, Math.ceil(filteredDepartments.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageDepartments = filteredDepartments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function hasDuplicateName(value, excludingId = '') {
    const normalized = value.trim().toLocaleLowerCase();
    return departments.some((department) => (
      department.id !== excludingId && department.name.trim().toLocaleLowerCase() === normalized
    ));
  }

  async function addDepartment(event) {
    event.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setActionError('Department name is required.');
      return;
    }
    if (hasDuplicateName(trimmedName)) {
      setActionError('A department with this name already exists.');
      return;
    }
    setSaving(true);
    setActionError('');
    setActionNotice('');
    try {
      await api.createDepartment(trimmedName, newStatus === 'active');
      setName('');
      setNewStatus('active');
      setShowCreateForm(false);
      setSearch('');
      setStatusFilter('all');
      setPage(1);
      setActionNotice('Department created successfully.');
      notifyDepartmentsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function updateDepartment(event, id) {
    event.preventDefault();
    if (saving) return;
    const trimmedName = editingName.trim();
    if (!trimmedName) {
      setActionError('Department name is required.');
      return;
    }
    if (hasDuplicateName(trimmedName, id)) {
      setActionError('A department with this name already exists.');
      return;
    }
    const department = departments.find((item) => item.id === id);
    const nextIsActive = editingStatus === 'active';
    if (department && department.isActive !== nextIsActive
      && !window.confirm(`Are you sure you want to ${nextIsActive ? 'activate' : 'deactivate'} "${department.name}"?`)) return;
    setSaving(true);
    setActionError('');
    setActionNotice('');
    try {
      await api.updateDepartment(id, trimmedName, nextIsActive);
      setEditingId('');
      setEditingName('');
      setActionNotice('Department updated successfully.');
      notifyDepartmentsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleDepartment(department) {
    if (savingId || saving) return;
    const nextIsActive = !department.isActive;
    if (!window.confirm(`Are you sure you want to ${nextIsActive ? 'activate' : 'deactivate'} "${department.name}"?`)) return;
    setSavingId(department.id);
    setActionError('');
    setActionNotice('');
    try {
      await api.setDepartmentStatus(department.id, nextIsActive);
      setActionNotice(`Department ${nextIsActive ? 'activated' : 'deactivated'} successfully.`);
      notifyDepartmentsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  async function deleteDepartment(department) {
    if (savingId || saving || Number(department.studentCount) > 0) return;
    if (!window.confirm(`Delete "${department.name}"? This action cannot be undone.`)) return;
    setSavingId(department.id);
    setActionError('');
    setActionNotice('');
    try {
      await api.deleteDepartment(department.id);
      setActionNotice('Department deleted successfully.');
      notifyDepartmentsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  function changeSearch(value) {
    setSearch(value);
    setPage(1);
  }

  function changeStatusFilter(value) {
    setStatusFilter(value);
    setPage(1);
  }

  return (
    <section className="admin-department-management" aria-labelledby="admin-department-heading">
      <header className="admin-department-management-header">
        <div>
          <p>REFERENCE DATA</p>
          <h1 id="admin-department-heading">Department Management</h1>
          <span>Manage the departments available for student registration.</span>
        </div>
        <div className="admin-department-counts" aria-label="Department totals">
          <article><strong>{departments.length.toLocaleString()}</strong><span>Total Departments</span></article>
          <article><strong>{Number(activeDepartments).toLocaleString()}</strong><span>Active Departments</span></article>
          <article><strong>{Number(inactiveDepartments).toLocaleString()}</strong><span>Inactive Departments</span></article>
        </div>
      </header>

      <div className="admin-department-toolbar">
        <label className="admin-department-search"><Search size={16} /><input value={search} onChange={(event) => changeSearch(event.target.value)} placeholder="Search departments…" aria-label="Search departments" /></label>
        <label className="admin-department-filter"><span>Status</span><select value={statusFilter} onChange={(event) => changeStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <button className="admin-primary" type="button" onClick={() => { setShowCreateForm((open) => !open); setActionError(''); setActionNotice(''); }}>{showCreateForm ? 'Cancel' : '+ Add Department'}</button>
      </div>

      {showCreateForm && <form className="admin-department-add" onSubmit={addDepartment}>
        <label htmlFor="new-department-name">Department Name<input id="new-department-name" value={name} onChange={(event) => setName(event.target.value)} maxLength="80" placeholder="Enter department name" required /></label>
        <label htmlFor="new-department-status">Status<select id="new-department-status" value={newStatus} onChange={(event) => setNewStatus(event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <button className="admin-primary" type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save Department'}</button>
      </form>}

      {error && <div className="admin-department-error" role="alert"><span>{error}</span><button className="admin-secondary" type="button" onClick={onRetry}>Retry</button></div>}
      {actionError && <p className="admin-department-action-error" role="alert">{actionError}</p>}
      {actionNotice && <p className="admin-department-action-success" role="status">{actionNotice}</p>}
      {loading && departments.length > 0 && <p className="admin-department-refreshing" role="status"><span className="admin-spinner small" />Refreshing departments…</p>}

      <div className="admin-department-table-scroll">
        <table className="admin-department-table">
          <thead><tr><th>No.</th><th>Department Name</th><th>Status</th><th>Created Date</th><th>Updated Date</th><th>Actions</th></tr></thead>
          <tbody>
            {loading && departments.length === 0 && <tr><td colSpan="6" className="admin-department-message"><span className="admin-spinner small" />Loading departments…</td></tr>}
            {!loading && !error && departments.length === 0 && <tr><td colSpan="6" className="admin-department-message">No departments available. Use Add Department to create one.</td></tr>}
            {!loading && !error && departments.length > 0 && filteredDepartments.length === 0 && <tr><td colSpan="6" className="admin-department-message">No departments match these filters.</td></tr>}
            {pageDepartments.map((department, index) => (
              <tr key={department.id}>
                <td>{(currentPage - 1) * pageSize + index + 1}</td>
                <td className="admin-department-name-cell">
                  {editingId === department.id
                    ? <form className="admin-department-edit" onSubmit={(event) => updateDepartment(event, department.id)}>
                      <input value={editingName} onChange={(event) => setEditingName(event.target.value)} maxLength="80" aria-label={`Department name for ${department.name}`} required />
                      <select value={editingStatus} onChange={(event) => setEditingStatus(event.target.value)} aria-label={`Status for ${department.name}`}><option value="active">Active</option><option value="inactive">Inactive</option></select>
                      <button type="submit" className="admin-department-icon-action" aria-label={`Save ${department.name}`} disabled={saving}><Check size={16} /></button>
                      <button type="button" className="admin-department-icon-action" aria-label="Cancel department edit" onClick={() => { setEditingId(''); setEditingName(''); }} disabled={saving}><X size={16} /></button>
                    </form>
                    : department.name}
                </td>
                <td><span className={`admin-department-status ${department.isActive ? 'active' : 'inactive'}`}>{department.isActive ? 'Active' : 'Inactive'}</span></td>
                <td><time dateTime={department.createdAt}>{formatDate(department.createdAt)}</time></td>
                <td><time dateTime={department.updatedAt}>{formatDate(department.updatedAt)}</time></td>
                <td className="admin-department-action-cell">
                  {editingId !== department.id && <div className="admin-department-actions">
                    <button type="button" className="admin-secondary" onClick={() => { setEditingId(department.id); setEditingName(department.name); setEditingStatus(department.isActive ? 'active' : 'inactive'); setActionError(''); setActionNotice(''); }} disabled={Boolean(savingId)}>Edit</button>
                    <button type="button" className="admin-secondary" onClick={() => toggleDepartment(department)} disabled={savingId === department.id || Boolean(saving)}>{savingId === department.id ? 'Saving…' : department.isActive ? 'Deactivate' : 'Activate'}</button>
                    <button type="button" className="admin-secondary danger" onClick={() => deleteDepartment(department)} disabled={Boolean(savingId) || Boolean(saving) || Number(department.studentCount) > 0} title={Number(department.studentCount) > 0 ? `Cannot delete: ${department.studentCount} students are assigned. Deactivate instead.` : 'Delete department'}>Delete</button>
                  </div>}
                  {editingId !== department.id && Number(department.studentCount) > 0 && <small className="admin-department-delete-note">{department.studentCount} students use this department; deactivate it instead of deleting.</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="admin-department-footer"><span>Showing <strong>{filteredDepartments.length ? (currentPage - 1) * pageSize + 1 : 0} to {Math.min(currentPage * pageSize, filteredDepartments.length)}</strong> of <strong>{filteredDepartments.length}</strong> departments</span><div><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={currentPage <= 1 || loading}>Previous</button><span>Page {currentPage} of {pageCount}</span><button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={currentPage >= pageCount || loading}>Next</button></div></footer>
    </section>
  );
}

function Select({ value, onChange, items, placeholder, disabled, includeAll = false, allowInactive = false, ...accessibility }) {
  return <span className="admin-select-wrap"><select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} {...accessibility}><option value="">{placeholder}</option>{items.map((item) => <option key={item.id} value={item.id} disabled={!allowInactive && item.isActive === false && String(item.id) !== String(value)}>{item.name}{item.isActive === false ? ' (Inactive)' : ''}</option>)}</select><ChevronDown size={15} /></span>;
}

function StudentModal({ modal, departments, regions, saving, onClose, onSave, onCreate, onError, onLoadStudent }) {
  const { type } = modal;
  const student = modal.student || {};
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const savingRef = useRef(saving);
  onCloseRef.current = onClose;
  savingRef.current = saving;
  const [values, setValues] = useState({
    firstName: student.firstName || '',
    lastName: student.lastName || '',
    phoneNumber: student.phoneNumber || '',
    departmentId: String(student.departmentId || student.department?.id || ''),
    regionId: String(student.regionId || student.region?.id || ''),
    zoneId: String(student.zoneId || student.zone?.id || ''),
    woredaId: String(student.woredaId || student.woreda?.id || ''),
    regionName: '',
    zoneName: '',
    woredaName: '',
    password: '',
    registrationStatus: student.registrationStatus || 'Pending',
  });
  const [zones, setZones] = useState([]);
  const [woredas, setWoredas] = useState([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingWoredas, setLoadingWoredas] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const previousFocus = document.activeElement;
    const focusableSelector = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
    const focusable = () => [...dialog.querySelectorAll(focusableSelector)];
    const initialFocus = focusable()[0] || dialog;
    const previousOverflow = document.body.style.overflow;
    initialFocus.focus();
    document.body.style.overflow = 'hidden';

    function handleDialogKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!savingRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault();
        items[0].focus();
      }
    }

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (!values.regionId) { setZones([]); return undefined; }
    const controller = new AbortController();
    setLoadingZones(true);
    api.zones(values.regionId, controller.signal).then(setZones).catch((error) => { if (error.name !== 'AbortError') onError(error); }).finally(() => { if (!controller.signal.aborted) setLoadingZones(false); });
    return () => controller.abort();
  }, [values.regionId]);

  useEffect(() => {
    if (!values.zoneId) { setWoredas([]); return undefined; }
    const controller = new AbortController();
    setLoadingWoredas(true);
    api.woredas(values.zoneId, controller.signal).then(setWoredas).catch((error) => { if (error.name !== 'AbortError') onError(error); }).finally(() => { if (!controller.signal.aborted) setLoadingWoredas(false); });
    return () => controller.abort();
  }, [values.zoneId]);

  function update(name, value) {
    setValues((current) => ({ ...current, [name]: value, ...(name === 'regionId' ? { zoneId: '', woredaId: '' } : {}), ...(name === 'zoneId' ? { woredaId: '' } : {}) }));
  }

  function submit(event) {
    event.preventDefault();
    const message = validateStudent(type === 'create'
      ? { ...values, regionId: values.regionName, zoneId: values.zoneName, woredaId: values.woredaName }
      : values);
    if (message) { setFormError(message); return; }
    if (type === 'create' && (values.password.length < 4 || values.password.length > 8)) {
      setFormError('Password must be 4 to 8 characters.');
      return;
    }
    if (!departments.some((item) => String(item.id) === values.departmentId)
      || (type !== 'create' && (
        !regions.some((item) => String(item.id) === values.regionId)
        || !zones.some((item) => String(item.id) === values.zoneId)
        || !woredas.some((item) => String(item.id) === values.woredaId)
      ))) {
      setFormError('Select a valid department, region, zone, and woreda.');
      return;
    }
    if (type === 'create') onCreate(values);
    else onSave(student.id, values);
  }

  return <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}><section ref={dialogRef} className="admin-modal" role="dialog" tabIndex="-1" aria-modal="true" aria-labelledby="admin-modal-title"><header><div><small>STUDENT RECORD</small><h2 id="admin-modal-title">{type === 'view' ? 'View Student' : type === 'create' ? 'Add Student' : 'Edit Student'}</h2></div><button className="admin-close" onClick={onClose} aria-label="Close dialog" disabled={saving}><X size={19} /></button></header>
    {type === 'view'
      ? modal.loading
        ? <p className="admin-student-detail-state"><span className="admin-spinner small" />Loading student record…</p>
        : modal.error
          ? <div className="admin-student-detail-state" role="alert"><span>{modal.error}</span><button type="button" className="admin-secondary" onClick={() => onLoadStudent(modal.studentId)}>Retry</button></div>
          : <div className="admin-detail-grid">
            <Detail label="First Name" value={student.firstName} />
            <Detail label="Last Name" value={student.lastName} />
            <Detail label="Phone Number" value={student.phoneNumber} />
            <Detail label="Department" value={departmentName(student)} />
            <Detail label="Region" value={studentField(student, 'region')} />
            <Detail label="Zone" value={studentField(student, 'zone')} />
            <Detail label="Woreda" value={studentField(student, 'woreda')} />
            <Detail label="Registration Date" value={formatStudentDate(student.registrationDate)} />
            <Detail label="Status" value={String(student.registrationStatus || 'Pending').replaceAll('_', ' ')} />
            <Detail label="Account Status" value={student.isActive === false ? 'Inactive' : 'Active'} />
          </div>
      : <form className="admin-edit-form" onSubmit={submit}>
      <label>First Name<input value={values.firstName} onChange={(event) => update('firstName', event.target.value)} maxLength="80" required /></label>
      <label>Last Name<input value={values.lastName} onChange={(event) => update('lastName', event.target.value)} maxLength="80" required /></label>
      <label>Phone Number<input value={values.phoneNumber} onChange={(event) => update('phoneNumber', event.target.value)} type="tel" maxLength="30" required /></label>
      <label>Department<Select value={values.departmentId} onChange={(value) => update('departmentId', value)} items={departments} placeholder="Select Department" /></label>
      {type === 'create' ? <>
        <label>Region<input value={values.regionName} onChange={(event) => update('regionName', event.target.value)} maxLength="80" required /></label>
        <label>Zone<input value={values.zoneName} onChange={(event) => update('zoneName', event.target.value)} maxLength="80" required /></label>
        <label>Woreda<input value={values.woredaName} onChange={(event) => update('woredaName', event.target.value)} maxLength="80" required /></label>
        <label>Password<input type="password" autoComplete="new-password" value={values.password} onChange={(event) => update('password', event.target.value)} minLength="4" maxLength="8" required /><small>Choose 4 to 8 characters.</small></label>
      </> : <>
        <label>Region<Select value={values.regionId} onChange={(value) => update('regionId', value)} items={regions} placeholder="Select Region" /></label>
        <label>Zone<Select value={values.zoneId} onChange={(value) => update('zoneId', value)} items={zones} placeholder={!values.regionId ? 'Select Region first' : loadingZones ? 'Loading zones...' : 'Select Zone'} disabled={!values.regionId || loadingZones} /></label>
        <label>Woreda<Select value={values.woredaId} onChange={(value) => update('woredaId', value)} items={woredas} placeholder={!values.zoneId ? 'Select Zone first' : loadingWoredas ? 'Loading woredas...' : 'Select Woreda'} disabled={!values.zoneId || loadingWoredas} /></label>
        <label>Registration Status<select value={values.registrationStatus} onChange={(event) => update('registrationStatus', event.target.value)}><option>Active</option><option>Registered</option><option>Pending</option><option>Not Registered</option></select></label>
      </>}
      {formError && <p className="admin-form-error" role="alert">{formError}</p>}
      <div className="admin-modal-actions"><button type="button" className="admin-secondary" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-primary" disabled={saving || (type !== 'create' && (loadingZones || loadingWoredas))}><Check size={16} />{saving ? 'Saving...' : type === 'create' ? 'Create Student' : 'Save Changes'}</button></div>
    </form>}
    {type === 'view' && <footer className="admin-modal-actions"><button className="admin-secondary" onClick={onClose}>Close</button></footer>}
  </section></div>;
}

function Detail({ label, value }) {
  return <div><span>{label}</span><strong>{value ?? '-'}</strong></div>;
}