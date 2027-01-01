import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Check,
  ChevronDown,
  Eye,
  FileText,
  FileSpreadsheet,
  GraduationCap,
  Image,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  XCircle,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import AdminUserManagement from './AdminUserManagement.jsx';
import AdminSettings from './AdminSettings.jsx';
import AdminContactMessages from './AdminContactMessages.jsx';
import PasswordField from './components/PasswordField.jsx';
import StudentInformationView from './components/StudentInformationView.jsx';
import AccountActionsMenu from './components/AccountActionsMenu.jsx';
import DatePicker from './components/DatePicker.jsx';
import FooterCredit from './components/FooterCredit.jsx';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import { notifyDepartmentsUpdated } from './services/departmentEvents.js';
import { notifyYearsUpdated } from './services/yearEvents.js';
import { passwordLengthError } from './utils/passwordValidation.js';
import { GENDER_OPTIONS, genderLabel } from './utils/studentFields.js';
import { YEAR_LEVELS } from '../shared/yearLevels.js';
import './admin.css';
import { useBranding } from './BrandingContext.jsx';
import LogoImage from './components/LogoImage.jsx';
import { AdminLogoPage, AdminProfilePage } from './AdminAccountSettings.jsx';

const PAGE_SIZE = 50;
const STUDENT_TABLE_COLUMNS = [
  ['First Name', 'firstName'],
  ['Middle Name', 'middleName'],
  ['Last Name', 'lastName'],
  ['Spiritual Name', 'spiritualName'],
  ['Birth Year (E.C.)', 'birthYear'],
  ['Email', 'email'],
  ['Mobile Number', 'phoneNumber'],
  ['Gender', 'gender'],
  ['Department', 'department'],
  ['Year (E.C.)', 'registrationYear'],
  ['Year Level', 'yearLevel'],
  ['Region', 'region'],
  ['Zone', 'zone'],
  ['Woreda', 'woreda'],
];
const STUDENT_TABLE_WIDTHS = [4, 5, 4, 5, 5, 5, 8, 7, 5, 8, 5, 6, 6, 5, 5, 17];
const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Department Management', icon: Building2 },
  { label: 'Year Management (E.C.)', icon: CalendarDays },
  { label: 'User Management', icon: Users },
  { label: 'Student Information', icon: GraduationCap },
  { label: 'Message Management', icon: Mail },
  { label: 'Settings', icon: Settings },
  { label: 'Logout', icon: LogOut },
];

function studentField(student, key) {
  return student?.[key]?.name || student?.[`${key}Name`] || '';
}

function departmentName(student) {
  return student?.department?.name || student?.departmentName || '';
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

function StudentTableCell({ value, label }) {
  const { t } = useTranslation();
  const displayValue = value == null || value === '' ? t('Not provided') : String(value);
  return <td data-label={t(label)} title={displayValue}>{displayValue}</td>;
}

function validateStudentFields(values, includeCreateFields = false, createRole = 'student') {
  const firstName = String(values.firstName || '').trim();
  const middleName = String(values.middleName || '').trim();
  const lastName = String(values.lastName || '').trim();
  const spiritualName = String(values.spiritualName || '').trim();
  const birthYear = values.birthYear === '' || values.birthYear == null ? null : Number(values.birthYear);
  const email = String(values.email || '').trim();
  const phoneNumber = String(values.phoneNumber || '').trim();
  const namePattern = /^[\p{L}\p{M} ]{1,80}$/u;
  const errors = {};
  if (!namePattern.test(firstName)) errors.firstName = firstName ? 'Enter a valid first name.' : 'First name is required.';
  if (!namePattern.test(middleName)) errors.middleName = middleName ? 'Enter a valid middle name.' : 'Middle name is required.';
  if (!namePattern.test(lastName)) errors.lastName = lastName ? 'Enter a valid last name.' : 'Last name is required.';
  if (includeCreateFields && createRole === 'student') {
    if (!spiritualName) errors.spiritualName = 'Spiritual name is required.';
    else if (Array.from(spiritualName).length < 2 || Array.from(spiritualName).length > 100) errors.spiritualName = 'Spiritual name must be 2-100 characters.';
    else if (!/^[\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]+$/u.test(spiritualName)) errors.spiritualName = 'Spiritual name must use Amharic (Ethiopic) or English letters.';
    if (!Number.isInteger(birthYear) || String(values.birthYear).length !== 4) errors.birthYear = 'Birth Year (E.C.) must be a 4-digit year.';
  } else if (spiritualName && (!/^[\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]+$/u.test(spiritualName) || Array.from(spiritualName).length < 2 || Array.from(spiritualName).length > 100)) {
    errors.spiritualName = 'Spiritual name must use Amharic (Ethiopic) or English letters.';
  } else if (birthYear != null) {
    if (!Number.isInteger(birthYear) || String(values.birthYear).length !== 4) {
      errors.birthYear = 'Birth Year (E.C.) must be a valid 4-digit year.';
    }
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
  if (!/^0[79][0-9]{8}$/.test(phoneNumber)) errors.phoneNumber = 'Enter 10 digits starting with 09 or 07.';
  if (!String(values.departmentId || '').trim()) errors.departmentId = 'Select a department.';
  if (includeCreateFields && createRole === 'student' && !String(values.registrationYearId || '').trim()) errors.registrationYearId = 'Select a year.';
  if (!YEAR_LEVELS.includes(values.yearLevel)) errors.yearLevel = 'Select a year level.';
  for (const [field, label] of [
    ['regionName', 'Region'],
    ['zoneName', 'Zone'],
    ['woredaName', 'Woreda'],
  ]) {
    const value = String(values[field] || '').trim();
    if (!value) errors[field] = `${label} is required.`;
    else if (value.length > 100) errors[field] = `${label} must be 100 characters or fewer.`;
  }
  if (!GENDER_OPTIONS.some((option) => option.value === values.gender)) errors.gender = 'Please select M or F.';
  if (includeCreateFields) {
    const passwordError = passwordLengthError(String(values.password || ''));
    if (passwordError) errors.password = passwordError;
  }
  return errors;
}

function validateStudent(values, includeCreateFields = false) {
  return Object.values(validateStudentFields(values, includeCreateFields))[0] || '';
}

function AppNotice({ notice, onDismiss }) {
  const { t } = useTranslation();
  if (!notice) return null;
  return <div className={`admin-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{t(notice.text, notice.values)}</span><button aria-label={t('Dismiss message')} onClick={onDismiss}><X size={15} /></button></div>;
}

export default function AdminDashboard() {
  const { t, language } = useTranslation();
  const { logoSrc } = useBranding();
  const [session, setSession] = useState({ status: 'checking', user: null, error: '' });
  const [activePage, setActivePage] = useState('Dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const [departments, setDepartments] = useState([]);
  const [years, setYears] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [registrationYearFilter, setRegistrationYearFilter] = useState('');
  const [yearLevelFilter, setYearLevelFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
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
  const [loadingYears, setLoadingYears] = useState(false);
  const [yearManagementError, setYearManagementError] = useState('');
  const [yearRefreshKey, setYearRefreshKey] = useState(0);
  const [savingStudent, setSavingStudent] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState(null);
  const [updatingStudentStatusId, setUpdatingStudentStatusId] = useState(null);
  const deletingStudentRef = useRef(false);
  const studentStatusActionRef = useRef(false);
  const studentViewRequestRef = useRef(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [exporting, setExporting] = useState('');
  const [connection, setConnection] = useState('checking');
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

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
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    api.adminAccountProfile(controller.signal)
      .then(({ profile }) => {
        if (controller.signal.aborted) return;
        setSession((current) => current.status === 'authenticated'
          ? { ...current, user: { ...current.user, ...profile } }
          : current);
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        if (error.status === 401) reportError(error);
        else setNotice({ type: 'error', text: error.message || 'Unable to load administrator profile.' });
      });
    return () => controller.abort();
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
    if (!accountMenuOpen) return undefined;
    function closeOnPointerDown(event) {
      if (!accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    }
    document.addEventListener('pointerdown', closeOnPointerDown);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (session.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    setLoadingDepartments(true);
    setDepartmentManagementError('');
    api.departments(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setDepartments(items);
        setConnection('connected');
      })
      .catch((error) => {
        if (controller.signal.aborted || error.name === 'AbortError') return;
        setDepartmentManagementError(error.message);
        reportError(error);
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
    setLoadingYears(true);
    setYearManagementError('');
    api.years(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setYears(items);
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.name !== 'AbortError') setYearManagementError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingYears(false);
      });
    return () => controller.abort();
  }, [session.status, yearRefreshKey]);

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
        year: registrationYearFilter,
        yearLevel: yearLevelFilter,
        gender: genderFilter,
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
  }, [session.status, activePage, departmentId, registrationYearFilter, yearLevelFilter, genderFilter, search, page, studentSortBy, studentSortOrder, refreshKey]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedDepartment = useMemo(
    () => departments.find((department) => String(department.id) === departmentId)?.name || '',
    [departments, departmentId],
  );
  const displayStart = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const displayEnd = Math.min(page * PAGE_SIZE, total);
  const noticeDisplayedInline = notice?.type === 'error' && (
    (activePage === 'Student Information' && notice.text === studentsError)
    || (activePage === 'Dashboard' && notice.text === analyticsError)
    || (activePage === 'Department Management' && notice.text === departmentManagementError)
  );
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
        year: registrationYearFilter,
        yearLevel: yearLevelFilter,
        gender: genderFilter,
        search,
        sortBy: studentSortBy,
        sortOrder: studentSortOrder,
      });
      if (!records.length) {
        setNotice({ type: 'info', text: 'There are no student records to export.' });
      } else {
        const {
          exportStudentsToExcel,
          exportStudentsToCsv,
          exportStudentsToSvg,
          exportStudentsToWord,
          printStudentsToPdf,
        } = await import('./utils/downloads.js');
        const exportActions = {
          word: {
            run: exportStudentsToWord,
            message: '{count} student records exported to Word.',
          },
          svg: {
            run: exportStudentsToSvg,
            message: 'Student table exported to SVG.',
          },
          excel: {
            run: exportStudentsToExcel,
            message: '{count} student records exported to Excel.',
          },
          csv: {
            run: exportStudentsToCsv,
            message: '{count} student records exported to CSV.',
          },
          pdf: {
            run: printStudentsToPdf,
            message: 'Student report opened for printing or saving as PDF.',
          },
        };
        const action = exportActions[kind];
        if (!action) throw new Error('Unsupported export format.');
        await action.run(records, selectedDepartment, language, {
          yearLevel: yearLevelFilter,
          gender: genderFilter,
          year: registrationYearFilter,
        });
        setNotice({ type: 'success', text: action.message, values: { count: records.length } });
      }
    } catch (error) {
      reportError(error);
    } finally {
      setExporting('');
    }
  }

  async function saveStudent(id, values, role = 'student') {
    if (savingStudent) return;
    const message = validateStudent(values);
    if (message) {
      setNotice({ type: 'error', text: message });
      return;
    }
    setSavingStudent(true);
    try {
      const profile = {
        firstName: values.firstName.trim(),
        middleName: values.middleName.trim(),
        lastName: values.lastName.trim(),
        spiritualName: values.spiritualName.trim() || null,
        birthYear: values.birthYear === '' ? null : Number(values.birthYear),
        email: values.email.trim() || null,
        phoneNumber: values.phoneNumber.trim(),
        gender: values.gender,
        yearLevel: values.yearLevel,
        departmentId: values.departmentId,
        regionName: values.regionName.trim(),
        zoneName: values.zoneName.trim(),
        woredaName: values.woredaName.trim(),
      };
      if (role === 'admin') await api.updateAdminUser(id, profile);
      else await api.updateStudent(id, {
        ...profile,
        registrationYearId: values.registrationYearId,
        registrationStatus: values.registrationStatus,
      });
      setModal(null);
      setNotice({ type: 'success', text: role === 'admin' ? 'Administrator profile updated.' : 'Student record updated.' });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      if (error.status === 401) reportError(error);
      return error;
    } finally {
      setSavingStudent(false);
    }
  }

  async function createStudent(values, role = 'student') {
    if (savingStudent) return;
    const errors = validateStudentFields(values, true, role);
    if (Object.keys(errors).length) {
      setNotice({ type: 'error', text: Object.values(errors)[0] });
      return;
    }
    if (!departments.some((item) => String(item.id) === values.departmentId)) {
      setNotice({ type: 'error', text: 'Choose a valid department.' });
      return;
    }
    if (role === 'student' && !years.some((item) => String(item.id) === values.registrationYearId && item.isActive)) {
      setNotice({ type: 'error', text: 'Choose a valid active year.' });
      return;
    }
    setSavingStudent(true);
    try {
      const newUser = {
        role,
        firstName: values.firstName.trim(),
        middleName: values.middleName.trim(),
        lastName: values.lastName.trim(),
        spiritualName: values.spiritualName.trim() || null,
        birthYear: values.birthYear === '' ? null : Number(values.birthYear),
        email: values.email.trim() || null,
        phoneNumber: values.phoneNumber.trim(),
        departmentId: values.departmentId,
        gender: values.gender,
        yearLevel: values.yearLevel,
        regionName: values.regionName.trim(),
        zoneName: values.zoneName.trim(),
        woredaName: values.woredaName.trim(),
        password: values.password,
        isActive: values.isActive,
      };
      if (role === 'student') newUser.registrationYearId = values.registrationYearId;
      await api.createUser(newUser);
      setModal(null);
      setNotice({ type: 'success', text: role === 'admin' ? 'Administrator account created.' : 'Student account created.' });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      if (error.status === 401) reportError(error);
      return error;
    } finally {
      setSavingStudent(false);
    }
  }

  async function deleteStudent(student) {
    if (deletingStudentRef.current || studentStatusActionRef.current) return;
    if (!window.confirm(t('Delete {name}’s student record? This cannot be undone.', { name: `${student.firstName} ${student.lastName}`.trim() }))) return;
    deletingStudentRef.current = true;
    setDeletingStudentId(student.id);
    try {
      await api.deleteStudent(student.id);
      setNotice({ type: 'success', text: 'Student record deleted.' });
      if (students.length === 1 && page > 1) setPage((value) => value - 1);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      reportError(error);
    } finally {
      deletingStudentRef.current = false;
      setDeletingStudentId(null);
    }
  }

  async function updateStudentStatus(student, isActive) {
    if (deletingStudentRef.current || studentStatusActionRef.current) return;
    studentStatusActionRef.current = true;
    setUpdatingStudentStatusId(student.id);
    try {
      await api.setUserStatus('student', student.id, isActive);
      setNotice({
        type: 'success',
        text: 'Student account is now {status}.',
        values: { status: isActive ? 'Active' : 'Inactive' },
      });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      reportError(error);
    } finally {
      studentStatusActionRef.current = false;
      setUpdatingStudentStatusId(null);
    }
  }

  async function loadStudentDetails(studentId, type = 'view') {
    if (studentViewRequestRef.current !== null) return;
    const requestKey = `${type}:${studentId}`;
    studentViewRequestRef.current = requestKey;
    setModal({ type, studentId, student: null, loading: true, error: '' });
    try {
      const { student: record } = await api.adminStudent(studentId);
      setModal((current) => current?.type === type && current.studentId === studentId
        ? { ...current, student: record, loading: false, error: '' }
        : current);
    } catch (error) {
      reportError(error);
      setModal((current) => current?.type === type && current.studentId === studentId
        ? { ...current, loading: false, error: error.message || 'Unable to load this student record.' }
        : current);
    } finally {
      if (studentViewRequestRef.current === requestKey) studentViewRequestRef.current = null;
    }
  }

  async function loadAdminDetails(adminId, type = 'editAdmin') {
    if (studentViewRequestRef.current !== null) return;
    const requestKey = `${type}:${adminId}`;
    studentViewRequestRef.current = requestKey;
    setModal({ type, studentId: adminId, student: null, loading: true, error: '' });
    try {
      const { user: record } = await api.userDetails('admin', adminId);
      setModal((current) => current?.type === type && current.studentId === adminId
        ? { ...current, student: record, loading: false, error: '' }
        : current);
    } catch (error) {
      reportError(error);
      setModal((current) => current?.type === type && current.studentId === adminId
        ? { ...current, loading: false, error: error.message || 'Unable to load this administrator record.' }
        : current);
    } finally {
      if (studentViewRequestRef.current === requestKey) studentViewRequestRef.current = null;
    }
  }

  function sortStudentsBy(field) {
    if (studentSortBy === field) {
      setStudentSortOrder((order) => order === 'asc' ? 'desc' : 'asc');
    } else {
      setStudentSortBy(field);
      setStudentSortOrder('asc');
    }
    setPage(1);
  }

  if (session.status === 'checking') return <main className="admin-checking"><span className="admin-spinner" />{t('Checking administrator session')}</main>;
  if (session.status === 'forbidden') {
    return <main className="admin-access-denied"><section className="admin-access-denied-panel"><p className="admin-eyebrow">MEKDELA AMBA UNIVERSITY</p><h1>{t('Access denied')}</h1><p className="admin-access-denied-message" role="alert">{t(session.error)}</p><button className="admin-secondary" onClick={logout} disabled={loggingOut}>{loggingOut ? t('Signing out…') : t('Sign out')}</button></section></main>;
  }
  if (session.status === 'signedOut' || session.status === 'signingIn') return <main className="admin-checking"><span className="admin-spinner" />{t('Redirecting to sign in')}</main>;

  const user = session.user;
  const dashboard = activePage === 'Dashboard';
  const showTable = dashboard || activePage === 'Student Information';
  const totalStudents = statistics?.totalStudents ?? statistics?.total ?? '-';
  const newStudents = statistics?.newStudents ?? statistics?.newRegistrations ?? '-';
  const totalDepartments = statistics?.totalDepartments ?? departments.length;
  const registrationRate = statistics?.registrationRate;
  const firstVisiblePage = Math.max(1, Math.min(page - 2, pageCount - 4));
  const visiblePages = Array.from({ length: Math.min(pageCount, 5) }, (_, index) => firstVisiblePage + index);
  const hasMorePages = pageCount > 5 && visiblePages.at(-1) < pageCount;
  return (
    <div className={`admin-shell ${sidebarOpen ? 'navigation-open' : ''}`}>
      {sidebarOpen && <button className="admin-navigation-backdrop" aria-label={t('Close navigation')} onClick={() => setSidebarOpen(false)} />}
      <aside className="admin-sidebar" id="admin-navigation">
        <div className="admin-sidebar-brand"><span className="admin-logo-mark"><LogoImage src={logoSrc} /></span><span className="admin-brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>{t('Student Management System')}</small></span></div>
        <nav className="admin-nav" aria-label={t('Admin navigation')}>
          {NAV_ITEMS.map(({ label, icon: Icon }) => <button key={label} className={`admin-nav-item ${activePage === label ? 'active' : ''} ${label === 'Logout' ? 'logout' : ''}`} aria-current={activePage === label ? 'page' : undefined} disabled={label === 'Logout' && loggingOut} onClick={() => label === 'Logout' ? logout() : (setActivePage(label), setNotice(null), setSidebarOpen(false))}><Icon size={19} /><span>{label === 'Logout' && loggingOut ? t('Logging out…') : t(label)}</span>{activePage === label && <i />}</button>)}
        </nav>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button className="admin-menu-toggle" type="button" aria-label={t(sidebarOpen ? 'Close navigation menu' : 'Open navigation menu')} aria-controls="admin-navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><Menu size={21} /></button>
          <div className="admin-header-title"><span>{t('Student Management System')}</span><h1>{t(activePage)}</h1></div>
          <div className="admin-topbar-actions">
            <div className="admin-account-menu-wrap" ref={accountMenuRef}>
              <button className="admin-user-menu" type="button" aria-label={t('Administrator account menu')} aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)}>
                <span className="admin-top-avatar">{user?.avatarUrl ? <img src={api.assetUrl(user.avatarUrl)} alt="" /> : adminInitials(user)}</span>
                <span><strong>{adminName(user)}</strong><small>{user?.email || t('Administrator account')}</small></span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {accountMenuOpen && <div className="admin-account-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setActivePage('My Profile'); setNotice(null); setAccountMenuOpen(false); }}><Settings size={16} />{t('My Profile')}</button>
                <button type="button" role="menuitem" onClick={() => { setActivePage('Change Logo'); setNotice(null); setAccountMenuOpen(false); }}><Image size={16} />{t('Change Logo')}</button>
                <button type="button" role="menuitem" disabled={loggingOut} onClick={() => { setAccountMenuOpen(false); logout(); }}><LogOut size={16} />{t(loggingOut ? 'Logging out…' : 'Logout')}</button>
              </div>}
            </div>
          </div>
        </header>
        {!showTable && notice && !noticeDisplayedInline && <div className="admin-page-content"><AppNotice notice={notice} onDismiss={() => setNotice(null)} /></div>}

        {showTable && <div className="admin-page-content">
          {dashboard && <section className="admin-statistics" aria-label={t('Dashboard statistics')}><StatCard label={t('Total Students')} value={totalStudents} icon={Users} tone="blue" /><StatCard label={t('New Students')} value={newStudents} icon={UserPlus} tone="green" /><StatCard label={t('Departments')} value={totalDepartments} icon={GraduationCap} tone="orange" /><StatCard label={t('Registration Rate')} value={registrationRate == null ? '-' : `${registrationRate}%`} icon={BarChart3} tone="navy" /></section>}

          {!noticeDisplayedInline && <AppNotice notice={notice} onDismiss={() => setNotice(null)} />}
          {!dashboard && <div className="admin-workspace table-only">
            <section className="admin-table-section">
              <div className="admin-toolbar"><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t('Search students by name, email, phone, or gender')} aria-label={t('Search student records')} /></label><label className="admin-department-filter"><span>{t('Department')}</span><Select value={departmentId} onChange={(value) => { setDepartmentId(value); setPage(1); }} items={departments} placeholder="All Departments" disabled={loadingDepartments} allowInactive /></label><label className="admin-year-level-filter"><span>{t('Year (E.C.)')}</span><Select value={registrationYearFilter} onChange={(value) => { setRegistrationYearFilter(value); setPage(1); }} items={[...years].sort((a, b) => b.year - a.year).map((year) => ({ id: String(year.year), name: String(year.year), isActive: year.isActive }))} placeholder="All Years" disabled={loadingYears} allowInactive /></label><label className="admin-year-level-filter"><span>{t('Year Level')}</span><select value={yearLevelFilter} onChange={(event) => { setYearLevelFilter(event.target.value); setPage(1); }} aria-label={t('Filter by year level')}><option value="">{t('All Year Levels')}</option>{YEAR_LEVELS.map((level) => <option key={level} value={level}>{t(level)}</option>)}</select></label><label className="admin-year-level-filter"><span>{t('Gender')}</span><select value={genderFilter} onChange={(event) => { setGenderFilter(event.target.value); setPage(1); }} aria-label={t('Filter by gender')}><option value="">{t('All Genders')}</option>{GENDER_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}</select></label><div className="admin-export-actions">
                <button className="admin-export-button admin-export-word" type="button" onClick={() => exportRecords('word')} disabled={exporting === 'word'}><FileText size={16} />{exporting === 'word' ? t('Preparing...') : t('Export to Word (.docx)')}</button>
                <button className="admin-export-button admin-export-svg" type="button" onClick={() => exportRecords('svg')} disabled={exporting === 'svg'}><Image size={16} />{exporting === 'svg' ? t('Preparing...') : t('Export to SVG (.svg)')}</button>
                <button className="admin-export-button admin-export-excel" type="button" onClick={() => exportRecords('excel')} disabled={exporting === 'excel'}><FileSpreadsheet size={16} />{exporting === 'excel' ? t('Preparing...') : t('Download Excel')}</button>
                <button className="admin-export-button admin-export-excel" type="button" onClick={() => exportRecords('csv')} disabled={exporting === 'csv'}><FileSpreadsheet size={16} />{exporting === 'csv' ? t('Preparing...') : t('Export to CSV (.csv)')}</button>
                <button className="admin-export-button admin-export-word" type="button" onClick={() => exportRecords('pdf')} disabled={exporting === 'pdf'}><Printer size={16} />{exporting === 'pdf' ? t('Preparing...') : t('Print / Save as PDF')}</button>
              </div><DatePicker language={language} t={t} />
              <label className="admin-mobile-table-sort"><span>{t('Sort by')}</span><select value={studentSortBy} onChange={(event) => { setStudentSortBy(event.target.value); setStudentSortOrder('asc'); }}>{[['Registration Date', 'registrationDate'], ...STUDENT_TABLE_COLUMNS.map(([label, field, sortField = field]) => [label, sortField])].map(([label, field]) => <option key={field} value={field}>{t(label)}</option>)}</select><button type="button" onClick={() => sortStudentsBy(studentSortBy)}>{t(studentSortOrder === 'asc' ? 'Ascending' : 'Descending')}</button></label>
            </div>
              {studentsError && <div className="admin-student-data-error" role="alert"><span>{t(studentsError)}</span><button className="admin-secondary" type="button" onClick={() => setRefreshKey((key) => key + 1)}>{t('Retry')}</button></div>}
              {loadingStudents && students.length > 0 && <p className="admin-student-loading" role="status"><span className="admin-spinner small" />{t('Loading student records…')}</p>}
              <div className="admin-table-scroll"><table className="admin-student-table"><colgroup>{STUDENT_TABLE_WIDTHS.map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup><thead><tr>
                <th>{t('No.')}</th>
                {STUDENT_TABLE_COLUMNS.map(([label, field, sortField = field]) => <th key={field} aria-sort={studentSortBy === sortField ? (studentSortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button className="admin-sort-button" type="button" title={t(label)} onClick={() => sortStudentsBy(sortField)} aria-label={t('Sort by {label}{order}', { label: t(label), order: studentSortBy === sortField ? `, ${t(studentSortOrder === 'asc' ? 'ascending' : 'descending')}` : '' })}>{t(label)}<span aria-hidden="true">{studentSortBy === sortField ? (studentSortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button>
                </th>)}
                <th>{t('Actions')}</th>
              </tr></thead><tbody>
                {loadingStudents && students.length === 0 && <tr><td className="admin-table-message" colSpan="16"><span className="admin-spinner small" />{t('Loading student records...')}</td></tr>}
                {!loadingStudents && studentsError && students.length === 0 && <tr><td className="admin-table-message" colSpan="16">{t('Student records are unavailable. Use Retry above.')}</td></tr>}
                {!loadingStudents && !studentsError && students.length === 0 && <tr><td className="admin-empty" colSpan="16"><strong>{t('No registered students found')}</strong><span>{t('Change the search or department filter, or register a student.')}</span></td></tr>}
                {students.map((student, index) => {
                  const rowNumber = (page - 1) * PAGE_SIZE + index + 1;
                  const fullName = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ').trim();
                  const values = {
                    fullName,
                    firstName: student.firstName,
                    middleName: student.middleName,
                    lastName: student.lastName,
                    spiritualName: student.spiritualName || '—',
                    birthYear: student.birthYear ?? '—',
                    email: student.email,
                    phoneNumber: student.phoneNumber,
                    gender: student.gender ? t(genderLabel(student.gender)) : null,
                    department: departmentName(student),
                    registrationYear: student.registrationYear ?? '—',
                    yearLevel: student.yearLevel ? t(student.yearLevel) : null,
                    region: studentField(student, 'region'),
                    zone: studentField(student, 'zone'),
                    woreda: studentField(student, 'woreda'),
                  };
                  const name = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ') || t('student');
                  const deleting = deletingStudentId !== null;
                  const actionBusy = deleting || updatingStudentStatusId !== null;
                  const blockedTitle = 'Wait for the current student action to finish.';
                  return <tr key={student.id} className="admin-student-data-row">
                    <StudentTableCell label="No." value={rowNumber} />
                    {STUDENT_TABLE_COLUMNS.map(([label, field]) => <StudentTableCell key={field} label={label} value={values[field]} />)}
                    <td className="admin-student-actions-cell" data-label={t('Actions')}><div className="admin-row-actions">
                      <button type="button" className="admin-view-button" title={t(actionBusy ? blockedTitle : 'View {name}’s information', { name })} aria-label={t(actionBusy ? 'View {name}’s information; disabled while a student action is in progress' : 'View {name}’s information', { name })} onClick={() => loadStudentDetails(student.id)} disabled={actionBusy}><Eye size={14} /></button>
                      <button type="button" title={t(actionBusy ? blockedTitle : 'Edit {name}’s record', { name })} aria-label={t(actionBusy ? 'Edit {name}’s record; disabled while a student action is in progress' : 'Edit {name}’s record', { name })} onClick={() => loadStudentDetails(student.id, 'edit')} disabled={actionBusy}><Pencil size={15} /></button>
                      <AccountActionsMenu
                        account={{ ...student, name }}
                        disabled={actionBusy}
                        onActivate={() => updateStudentStatus(student, true)}
                        onDeactivate={() => updateStudentStatus(student, false)}
                        onDelete={() => deleteStudent(student)}
                      />
                    </div></td>
                  </tr>;
                })}
              </tbody></table></div>
              <footer className="admin-table-footer"><span>{t('Showing')} <strong>{displayStart} {t('to')} {displayEnd}</strong> {t('of')} <strong>{total}</strong> {t('students')}</span><div><button aria-label={t('Previous page')} onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loadingStudents}><ArrowLeft size={15} />{t('Previous')}</button>{visiblePages.map((number) => <button key={number} className={number === page ? 'current' : ''} onClick={() => setPage(number)} disabled={loadingStudents}>{number}</button>)}{hasMorePages && <><span>...</span><button onClick={() => setPage(pageCount)} disabled={loadingStudents}>{pageCount}</button></>}<span>{t('Page')} {page} {t('of')} {pageCount}</span><button aria-label={t('Next page')} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount || loadingStudents}>{t('Next')}<ArrowRight size={15} /></button></div></footer>
            </section>
          </div>}

          {dashboard && <DashboardAnalytics
            analytics={analytics}
            loading={loadingAnalytics}
            error={analyticsError}
            onRetry={() => setRefreshKey((key) => key + 1)}
          />}

          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>{t('System Status')}: {t(connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...')}</span><span className="admin-session-status"><ShieldCheck size={17} />{t('Administrator session secured')}</span></footer>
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
          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>{t('System Status')}: {t(connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...')}</span><span className="admin-session-status"><ShieldCheck size={17} />{t('Administrator session secured')}</span></footer>
        </div>}

        {activePage === 'Year Management (E.C.)' && <div className="admin-page-content">
          <YearManagement
            years={years}
            loading={loadingYears}
            error={yearManagementError}
            onRetry={() => setYearRefreshKey((key) => key + 1)}
            onRefresh={() => {
              setYearRefreshKey((key) => key + 1);
              setRefreshKey((key) => key + 1);
            }}
          />
          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>{t('System Status')}: {t(connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...')}</span><span className="admin-session-status"><ShieldCheck size={17} />{t('Administrator session secured')}</span></footer>
        </div>}

        {activePage === 'User Management' && <AdminUserManagement
          departments={departments}
          years={years}
          currentAdminId={session.user?.id}
          refreshKey={refreshKey}
          onAddStudent={() => setModal({ type: 'create', student: {} })}
          onEditUser={(managedUser) => managedUser.role === 'student'
            ? loadStudentDetails(managedUser.id, 'edit')
            : loadAdminDetails(managedUser.id, 'editAdmin')}
          onDataChanged={() => setRefreshKey((key) => key + 1)}
        />}

        {activePage === 'Message Management' && <div className="admin-page-content">
          <AdminContactMessages />
        </div>}

        {activePage === 'Settings' && <AdminSettings
          onUserUpdated={(updatedUser) => setSession((current) => ({
            ...current,
            user: { ...current.user, ...updatedUser },
          }))}
        />}
        {activePage === 'My Profile' && <div className="admin-page-content">
          <AdminProfilePage onUserUpdated={(updatedUser) => setSession((current) => ({
            ...current,
            user: { ...current.user, ...updatedUser },
          }))} />
          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>{t('System Status')}: {t(connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...')}</span><span className="admin-session-status"><ShieldCheck size={17} />{t('Administrator session secured')}</span></footer>
        </div>}
        {activePage === 'Change Logo' && <div className="admin-page-content">
          <AdminLogoPage />
          <footer className="admin-system-footer"><span className={`connection-dot ${connection}`} /><span>{t('System Status')}: {t(connection === 'connected' ? 'API connected' : connection === 'issue' ? 'Connection issue' : 'Checking...')}</span><span className="admin-session-status"><ShieldCheck size={17} />{t('Administrator session secured')}</span></footer>
        </div>}
        <FooterCredit />
      </main>

      {modal && <StudentModal key={`${modal.type}-${modal.student?.id || modal.studentId || 'new'}-${modal.loading ? 'loading' : 'ready'}`} modal={modal} departments={departments} years={years} saving={savingStudent} onClose={() => { if (!savingStudent) setModal(null); }} onSave={saveStudent} onCreate={createStudent} onLoadStudent={modal.type === 'editAdmin' ? loadAdminDetails : loadStudentDetails} onEditStudent={(studentId) => loadStudentDetails(studentId, 'edit')} />}
    </div>
  );
}

function StatCard({ label, value, icon: Icon, tone }) {
  return <article className={`admin-stat-card ${tone}`}><span><Icon size={27} /></span><div><strong>{typeof value === 'number' ? value.toLocaleString() : value}</strong><small>{label}</small></div></article>;
}

function DashboardAnalytics({ analytics, loading, error, onRetry }) {
  const { t, language } = useTranslation();
  const departmentStatistics = analytics?.departmentStatistics || [];
  const regionStatistics = analytics?.regionStatistics || [];
  const genderStatistics = (analytics?.genderStatistics || []).map((item) => ({
    id: item.gender || 'not-provided',
    name: t(genderLabel(item.gender)),
    studentCount: item.studentCount,
  }));
  const registrationTrends = analytics?.registrationTrends || [];
  const maxDepartmentCount = Math.max(1, ...departmentStatistics.map((item) => item.studentCount));
  const maxRegionCount = Math.max(1, ...regionStatistics.map((item) => item.studentCount));
  const maxGenderCount = Math.max(1, ...genderStatistics.map((item) => item.studentCount));
  const maxTrendCount = Math.max(0, ...registrationTrends.map((item) => item.registrations));

  function renderDistribution(items, maxCount) {
    if (loading) return <p className="admin-analytics-message">{t('Loading statistics...')}</p>;
    if (!items.length) return <p className="admin-analytics-message">{t('No records available.')}</p>;
    return <ul className="admin-analytics-list">{items.map((item) => (
      <li key={item.id}>
        <span className="admin-analytics-label" title={item.name}>{item.name}</span>
        <span className="admin-analytics-meter" aria-hidden="true"><i style={{ width: `${(item.studentCount / maxCount) * 100}%` }} /></span>
        <strong>{Number(item.studentCount).toLocaleString()}</strong>
      </li>
    ))}</ul>;
  }

  return (
    <section className="admin-analytics" aria-label={t('Registration analytics')}>
      {error && <div className="admin-analytics-error" role="alert">{t(error)}<button className="admin-secondary" onClick={onRetry}>{t('Retry')}</button></div>}
      <AnalyticsPanel title="Department Statistics" subtitle="Registered students by department">
        {renderDistribution(departmentStatistics, maxDepartmentCount)}
      </AnalyticsPanel>
      <AnalyticsPanel title="Region Statistics" subtitle="Registered students by region">
        {renderDistribution(regionStatistics, maxRegionCount)}
      </AnalyticsPanel>
      <AnalyticsPanel title="Gender Statistics" subtitle="Student records by gender">
        {renderDistribution(genderStatistics, maxGenderCount)}
      </AnalyticsPanel>
      <AnalyticsPanel title="Registration Trends" subtitle="Monthly registrations over the past 12 months">
        {loading
          ? <p className="admin-analytics-message">{t('Loading trends...')}</p>
          : registrationTrends.length
            ? <div className="admin-trend-chart" role="img" aria-label={t('Monthly student registrations for the past 12 months')}>
              {registrationTrends.map((item) => {
                const date = new Date(`${item.month}-01T00:00:00`);
                const height = maxTrendCount ? Math.max(item.registrations ? 8 : 0, (item.registrations / maxTrendCount) * 100) : 0;
                return <div key={item.month} title={t('{month}: {count} registrations', { month: date.toLocaleDateString(language === 'am' ? 'am-ET' : 'en-US', { month: 'long', year: 'numeric' }), count: item.registrations })}>
                  <span><i style={{ height: `${height}%` }} /></span>
                  <small>{date.toLocaleDateString(language === 'am' ? 'am-ET' : 'en-US', { month: 'short' })}</small>
                </div>;
              })}
            </div>
            : <p className="admin-analytics-message">{t('No registration history available.')}</p>}
      </AnalyticsPanel>
    </section>
  );
}

function AnalyticsPanel({ title, subtitle, children }) {
  const { t } = useTranslation();
  return <article className="admin-analytics-panel">
    <header><div><h2>{t(title)}</h2><p>{t(subtitle)}</p></div></header>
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
  const { t, language } = useTranslation();
  const [departmentModal, setDepartmentModal] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [modalError, setModalError] = useState('');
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
      : new Intl.DateTimeFormat(language === 'am' ? 'am-ET' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  async function saveDepartment({ id, name, isActive }) {
    if (saving) return;
    const department = id ? departments.find((item) => item.id === id) : null;
    if (department && department.isActive !== isActive
      && !window.confirm(t('Are you sure you want to {action} “{name}”?', { action: t(isActive ? 'activate' : 'deactivate'), name: department.name }))) return;
    setSaving(true);
    setModalError('');
    try {
      if (id) {
        await api.updateDepartment(id, name, isActive);
      } else {
        await api.createDepartment(name, isActive);
        setSearch('');
        setStatusFilter('all');
        setPage(1);
      }
      setDepartmentModal(null);
      setActionError('');
      setActionNotice(id ? 'Department updated successfully.' : 'Department created successfully.');
      notifyDepartmentsUpdated();
      onRefresh();
    } catch (requestError) {
      setModalError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleDepartment(department) {
    if (savingId || saving) return;
    const nextIsActive = !department.isActive;
    if (!window.confirm(t('Are you sure you want to {action} “{name}”?', { action: t(nextIsActive ? 'activate' : 'deactivate'), name: department.name }))) return;
    setSavingId(department.id);
    setActionError('');
    setActionNotice('');
    try {
      await api.setDepartmentStatus(department.id, nextIsActive);
      setActionNotice(nextIsActive ? 'Department activated successfully.' : 'Department deactivated successfully.');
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
    if (!window.confirm(t('Delete “{name}”? This action cannot be undone.', { name: department.name }))) return;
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
    <section className="admin-department-management" aria-label={t('Department Management')}>
      <header className="admin-department-management-header">
        <button className="admin-primary" type="button" onClick={() => { setModalError(''); setDepartmentModal({ department: null }); }}>+ {t('Add Department')}</button>
      </header>

      <div className="admin-department-counts" aria-label={t('Department totals')}>
        <DepartmentStat icon={Building2} label={t('Total')} value={(loading || error) && departments.length === 0 ? '—' : departments.length} />
        <DepartmentStat icon={CheckCircle2} label={t('Active')} value={(loading || error) && departments.length === 0 ? '—' : activeDepartments} tone="active" />
        <DepartmentStat icon={XCircle} label={t('Inactive')} value={(loading || error) && departments.length === 0 ? '—' : inactiveDepartments} tone="inactive" />
      </div>

      <div className="admin-department-toolbar">
        <label className="admin-department-search"><Search size={16} /><input value={search} onChange={(event) => changeSearch(event.target.value)} placeholder={t('Search departments…')} aria-label={t('Search departments')} /></label>
        <label className="admin-department-filter"><span>{t('Status')}</span><select value={statusFilter} onChange={(event) => changeStatusFilter(event.target.value)}><option value="all">{t('All statuses')}</option><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>
      </div>

      {actionError && <p className="admin-department-action-error" role="alert">{t(actionError)}</p>}
      {actionNotice && <p className="admin-department-action-success" role="status">{t(actionNotice)}</p>}
      {loading && departments.length > 0 && <p className="admin-department-refreshing" role="status"><span className="admin-spinner small" />{t('Refreshing departments…')}</p>}

      <div className="admin-department-table-scroll">
        <table className="admin-department-table">
          <thead><tr><th>{t('No.')}</th><th>{t('Department Name')}</th><th>{t('Status')}</th><th>{t('Created Date')}</th><th>{t('Updated Date')}</th><th>{t('Actions')}</th></tr></thead>
          <tbody>
            {loading && departments.length === 0 && <tr><td colSpan="6" className="admin-department-message"><span className="admin-spinner small" />{t('Loading departments…')}</td></tr>}
            {!loading && error && <tr><td colSpan="6" className="admin-department-error-row" role="alert"><span>{t(error)}</span><button className="admin-secondary" type="button" onClick={onRetry}>{t('Retry')}</button></td></tr>}
            {!loading && !error && departments.length === 0 && <tr><td colSpan="6" className="admin-department-message">{t('No departments available. Use Add Department to create one.')}</td></tr>}
            {!loading && !error && departments.length > 0 && filteredDepartments.length === 0 && <tr><td colSpan="6" className="admin-department-message">{t('No departments match these filters.')}</td></tr>}
            {pageDepartments.map((department, index) => (
              <tr key={department.id}>
                <td>{(currentPage - 1) * pageSize + index + 1}</td>
                <td className="admin-department-name-cell">{department.name}</td>
                <td><DepartmentStatusBadge isActive={department.isActive} /></td>
                <td><time dateTime={department.createdAt}>{formatDate(department.createdAt)}</time></td>
                <td><time dateTime={department.updatedAt}>{formatDate(department.updatedAt)}</time></td>
                <td className="admin-department-action-cell">
                  <div className="admin-department-actions">
                    <button type="button" className="admin-secondary" onClick={() => { setModalError(''); setDepartmentModal({ department }); }} disabled={Boolean(savingId) || saving}>{t('Edit')}</button>
                    <button type="button" className="admin-secondary" onClick={() => toggleDepartment(department)} disabled={savingId === department.id || Boolean(saving)}>{savingId === department.id ? t('Saving…') : t(department.isActive ? 'Deactivate' : 'Activate')}</button>
                    <button type="button" className="admin-secondary danger" onClick={() => deleteDepartment(department)} disabled={Boolean(savingId) || Boolean(saving) || Number(department.studentCount) > 0} title={t(Number(department.studentCount) > 0 ? 'Cannot delete: {count} students are assigned. Deactivate instead.' : 'Delete department', { count: department.studentCount })}>{t('Delete')}</button>
                  </div>
                  {Number(department.studentCount) > 0 && <small className="admin-department-delete-note">{t('{count} students use this department; deactivate it instead of deleting.', { count: department.studentCount })}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="admin-department-footer"><span>{t('Showing')} <strong>{filteredDepartments.length ? (currentPage - 1) * pageSize + 1 : 0} {t('to')} {Math.min(currentPage * pageSize, filteredDepartments.length)}</strong> {t('of')} <strong>{filteredDepartments.length}</strong> {t('departments')}</span><div><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={currentPage <= 1 || loading}>{t('Previous')}</button><span>{t('Page')} {currentPage} {t('of')} {pageCount}</span><button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={currentPage >= pageCount || loading}>{t('Next')}</button></div></footer>
      {departmentModal && <DepartmentModal
        key={departmentModal.department?.id || 'new'}
        department={departmentModal.department}
        departments={departments}
        error={modalError}
        saving={saving}
        onClose={() => { if (!saving) setDepartmentModal(null); }}
        onSave={saveDepartment}
      />}
    </section>
  );
}

function YearManagement({
  years,
  loading,
  error,
  onRetry,
  onRefresh,
}) {
  const { t, language } = useTranslation();
  const [yearModal, setYearModal] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [modalError, setModalError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const pageSize = 8;
  const activeYears = years.filter((year) => year.isActive).length;
  const inactiveYears = years.length - activeYears;
  const normalizedSearch = search.trim();
  const filteredYears = years.filter((year) => (
    (!normalizedSearch || String(year.year).includes(normalizedSearch))
    && (statusFilter === 'all' || year.isActive === (statusFilter === 'active'))
  ));
  const pageCount = Math.max(1, Math.ceil(filteredYears.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageYears = filteredYears.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : new Intl.DateTimeFormat(language === 'am' ? 'am-ET' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  async function saveYear({ id, year, isActive }) {
    if (saving) return;
    const current = id ? years.find((item) => item.id === id) : null;
    if (current && current.isActive !== isActive
      && !window.confirm(t('Are you sure you want to {action} “{name}”?', { action: t(isActive ? 'activate' : 'deactivate'), name: String(current.year) }))) return;
    setSaving(true);
    setModalError('');
    try {
      if (id) await api.updateYear(id, year, isActive);
      else await api.createYear(year, isActive);
      setYearModal(null);
      setActionError('');
      setActionNotice(id ? 'Year updated successfully.' : 'Year created successfully.');
      notifyYearsUpdated();
      onRefresh();
    } catch (requestError) {
      setModalError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleYear(year) {
    if (savingId || saving) return;
    const nextIsActive = !year.isActive;
    if (!window.confirm(t('Are you sure you want to {action} “{name}”?', { action: t(nextIsActive ? 'activate' : 'deactivate'), name: String(year.year) }))) return;
    setSavingId(year.id);
    setActionError('');
    setActionNotice('');
    try {
      await api.setYearStatus(year.id, nextIsActive);
      setActionNotice(nextIsActive ? 'Year activated successfully.' : 'Year deactivated successfully.');
      notifyYearsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  async function deleteYear(year) {
    if (savingId || saving || Number(year.studentCount) > 0) return;
    if (!window.confirm(t('Delete “{name}”? This action cannot be undone.', { name: String(year.year) }))) return;
    setSavingId(year.id);
    setActionError('');
    setActionNotice('');
    try {
      await api.deleteYear(year.id);
      setActionNotice('Year deleted successfully.');
      notifyYearsUpdated();
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  return (
    <section className="admin-department-management admin-year-management" aria-label={t('Year Management (E.C.)')}>
      <header className="admin-department-management-header">
        <button className="admin-primary" type="button" onClick={() => { setModalError(''); setYearModal({ year: null }); }}>+ {t('Add Year')}</button>
      </header>
      <div className="admin-department-counts" aria-label={t('Year totals')}>
        <DepartmentStat icon={CalendarDays} label={t('Total')} value={(loading || error) && years.length === 0 ? '—' : years.length} />
        <DepartmentStat icon={CheckCircle2} label={t('Active')} value={(loading || error) && years.length === 0 ? '—' : activeYears} tone="active" />
        <DepartmentStat icon={XCircle} label={t('Inactive')} value={(loading || error) && years.length === 0 ? '—' : inactiveYears} tone="inactive" />
      </div>
      <div className="admin-department-toolbar">
        <label className="admin-department-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t('Search years…')} aria-label={t('Search years')} /></label>
        <label className="admin-department-filter"><span>{t('Status')}</span><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">{t('All statuses')}</option><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>
      </div>
      {actionError && <p className="admin-department-action-error" role="alert">{t(actionError)}</p>}
      {actionNotice && <p className="admin-department-action-success" role="status">{t(actionNotice)}</p>}
      {loading && years.length > 0 && <p className="admin-department-refreshing" role="status"><span className="admin-spinner small" />{t('Refreshing years…')}</p>}
      <div className="admin-department-table-scroll">
        <table className="admin-department-table">
          <thead><tr><th>{t('No.')}</th><th>{t('Year E.C.')}</th><th>{t('Status')}</th><th>{t('Created Date')}</th><th>{t('Updated Date')}</th><th>{t('Actions')}</th></tr></thead>
          <tbody>
            {loading && years.length === 0 && <tr><td colSpan="6" className="admin-department-message"><span className="admin-spinner small" />{t('Loading years…')}</td></tr>}
            {!loading && error && <tr><td colSpan="6" className="admin-department-error-row" role="alert"><span>{t(error)}</span><button className="admin-secondary" type="button" onClick={onRetry}>{t('Retry')}</button></td></tr>}
            {!loading && !error && years.length === 0 && <tr><td colSpan="6" className="admin-department-message">{t('No years available. Use Add Year to create one.')}</td></tr>}
            {!loading && !error && years.length > 0 && filteredYears.length === 0 && <tr><td colSpan="6" className="admin-department-message">{t('No years match these filters.')}</td></tr>}
            {pageYears.map((year, index) => (
              <tr key={year.id}>
                <td>{(currentPage - 1) * pageSize + index + 1}</td>
                <td className="admin-department-name-cell">{year.year}</td>
                <td><DepartmentStatusBadge isActive={year.isActive} /></td>
                <td><time dateTime={year.createdAt}>{formatDate(year.createdAt)}</time></td>
                <td><time dateTime={year.updatedAt}>{formatDate(year.updatedAt)}</time></td>
                <td className="admin-department-action-cell">
                  <div className="admin-department-actions">
                    <button type="button" className="admin-secondary" onClick={() => { setModalError(''); setYearModal({ year }); }} disabled={Boolean(savingId) || saving}>{t('Edit')}</button>
                    <button type="button" className="admin-secondary" onClick={() => toggleYear(year)} disabled={savingId === year.id || Boolean(saving)}>{savingId === year.id ? t('Saving…') : t(year.isActive ? 'Deactivate' : 'Activate')}</button>
                    <button type="button" className="admin-secondary danger" onClick={() => deleteYear(year)} disabled={Boolean(savingId) || Boolean(saving) || Number(year.studentCount) > 0} title={t(Number(year.studentCount) > 0 ? 'Cannot delete: {count} students are registered in this year. Deactivate instead.' : 'Delete year', { count: year.studentCount })}>{t('Delete')}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="admin-department-footer"><span>{t('Showing')} <strong>{filteredYears.length ? (currentPage - 1) * pageSize + 1 : 0} {t('to')} {Math.min(currentPage * pageSize, filteredYears.length)}</strong> {t('of')} <strong>{filteredYears.length}</strong> {t('years')}</span><div><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={currentPage <= 1 || loading}>{t('Previous')}</button><span>{t('Page')} {currentPage} {t('of')} {pageCount}</span><button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={currentPage >= pageCount || loading}>{t('Next')}</button></div></footer>
      {yearModal && <YearModal
        key={yearModal.year?.id || 'new'}
        year={yearModal.year}
        years={years}
        error={modalError}
        saving={saving}
        onClose={() => { if (!saving) setYearModal(null); }}
        onSave={saveYear}
      />}
    </section>
  );
}

function YearModal({ year, years, error, saving, onClose, onSave }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(year ? String(year.year) : '');
  const [status, setStatus] = useState(year ? (year.isActive ? 'active' : 'inactive') : 'active');
  const [yearError, setYearError] = useState('');

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose, saving]);

  async function submit(event) {
    event.preventDefault();
    const numericYear = Number(value);
    if (!/^\d{4}$/.test(value) || !Number.isInteger(numericYear)) {
      setYearError('Year E.C. must be a 4-digit year.');
      return;
    }
    if (years.some((item) => item.id !== year?.id && item.year === numericYear)) {
      setYearError('This year already exists.');
      return;
    }
    setYearError('');
    await onSave({ id: year?.id, year: value, isActive: status === 'active' });
  }

  return <div className="admin-modal-backdrop">
    <section className="admin-modal admin-department-modal" role="dialog" aria-modal="true" aria-labelledby="year-modal-title">
      <header>
        <div><small>{t('YEAR (E.C.)')}</small><h2 id="year-modal-title">{t(year ? 'Edit Year' : 'Add Year')}</h2></div>
        <button className="admin-close" type="button" aria-label={t('Close dialog')} onClick={onClose} disabled={saving}><X size={18} /></button>
      </header>
      <form className="admin-department-modal-form" onSubmit={submit}>
        <label htmlFor="year-value">{t('Year E.C.')}<input id="year-value" autoFocus value={value} onChange={(event) => { setValue(event.target.value.replace(/[^0-9]/g, '').slice(0, 4)); setYearError(''); }} type="number" inputMode="numeric" step="1" required aria-invalid={Boolean(yearError)} aria-describedby={yearError ? 'year-value-error' : undefined} /></label>
        {yearError && <small id="year-value-error" className="admin-edit-field-error" role="alert">{t(yearError)}</small>}
        <label htmlFor="year-status">{t('Status')}<select id="year-status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>
        {error && <p className="admin-form-error" role="alert">{t(error)}</p>}
        <div className="admin-modal-actions"><button type="button" className="admin-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button><button type="submit" className="admin-primary" disabled={saving || !value}>{saving ? t('Saving…') : t('Save')}</button></div>
      </form>
    </section>
  </div>;
}

function DepartmentStat({ icon: Icon, label, value, tone = 'total' }) {
  return <article className={`admin-department-stat ${tone}`}>
    <span className="admin-department-stat-icon"><Icon size={18} /></span>
    <span><small>{label}</small><strong>{Number.isFinite(value) ? value.toLocaleString() : value}</strong></span>
  </article>;
}

function DepartmentStatusBadge({ isActive }) {
  const { t } = useTranslation();
  return <span className={`admin-department-status ${isActive ? 'active' : 'inactive'}`}>{t(isActive ? 'Active' : 'Inactive')}</span>;
}

function DepartmentModal({ department, departments, error, saving, onClose, onSave }) {
  const { t } = useTranslation();
  const [name, setName] = useState(department?.name || '');
  const [status, setStatus] = useState(department ? (department.isActive ? 'active' : 'inactive') : 'active');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose, saving]);

  async function submit(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Department name is required.');
      return;
    }
    if (departments.some((item) => (
      item.id !== department?.id
      && item.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase()
    ))) {
      setNameError('A department with this name already exists.');
      return;
    }
    setNameError('');
    await onSave({ id: department?.id, name: trimmedName, isActive: status === 'active' });
  }

  return <div className="admin-modal-backdrop">
    <section className="admin-modal admin-department-modal" role="dialog" aria-modal="true" aria-labelledby="department-modal-title">
      <header>
        <div><small>{t('DEPARTMENT')}</small><h2 id="department-modal-title">{t(department ? 'Edit Department' : 'Add Department')}</h2></div>
        <button className="admin-close" type="button" aria-label={t('Close dialog')} onClick={onClose} disabled={saving}><X size={18} /></button>
      </header>
      <form className="admin-department-modal-form" onSubmit={submit}>
        <label htmlFor="department-name">{t('Department Name')}<input id="department-name" autoFocus value={name} onChange={(event) => { setName(event.target.value); setNameError(''); }} maxLength="80" placeholder={t('Enter department name')} required aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'department-name-error' : undefined} /></label>
        {nameError && <small id="department-name-error" className="admin-edit-field-error" role="alert">{t(nameError)}</small>}
        <label htmlFor="department-status">{t('Status')}<select id="department-status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>
        {error && <p className="admin-form-error" role="alert">{t(error)}</p>}
        <div className="admin-modal-actions"><button type="button" className="admin-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button><button type="submit" className="admin-primary" disabled={saving || !name.trim()}>{saving ? t('Saving…') : t('Save')}</button></div>
      </form>
    </section>
  </div>;
}

function Select({ value, onChange, items, placeholder, disabled, allowInactive = false, ...accessibility }) {
  const { t } = useTranslation();
  return <span className="admin-select-wrap"><select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} {...accessibility}><option value="">{t(placeholder)}</option>{items.map((item) => <option key={item.id} value={item.id} disabled={!allowInactive && item.isActive === false && String(item.id) !== String(value)}>{item.name}{item.isActive === false ? ` (${t('Inactive')})` : ''}</option>)}</select><ChevronDown size={15} /></span>;
}

function StudentModal({ modal, departments, years, saving, onClose, onSave, onCreate, onLoadStudent, onEditStudent }) {
  const { t } = useTranslation();
  const { type } = modal;
  const student = modal.student || {};
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const savingRef = useRef(saving);
  onCloseRef.current = onClose;
  savingRef.current = saving;
  const [values, setValues] = useState({
    firstName: student.firstName || '',
    middleName: student.middleName || '',
    lastName: student.lastName || '',
    spiritualName: student.spiritualName || '',
    birthYear: student.birthYear ?? '',
    email: student.email || '',
    phoneNumber: student.phoneNumber || '',
    gender: student.gender || '',
    yearLevel: student.yearLevel || '',
    departmentId: String(student.departmentId || student.department?.id || ''),
    registrationYearId: String(student.registrationYearId || ''),
    regionName: student.regionName || student.region?.name || '',
    zoneName: student.zoneName || student.zone?.name || '',
    woredaName: student.woredaName || student.woreda?.name || '',
    password: '',
    isActive: student.isActive ?? true,
    registrationStatus: student.registrationStatus || 'Pending',
  });
  const createRole = modal.role || 'student';
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [existingStudentId, setExistingStudentId] = useState('');
  const submittingRef = useRef(false);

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

  function update(name, value) {
    setValues((current) => ({
      ...current,
      [name]: value,
    }));
    setFieldErrors((current) => ({
      ...current,
      [name]: undefined,
    }));
    setFormError('');
    setExistingStudentId('');
  }

  function showRequiredLocationError(field, label) {
    return (event) => {
      event.preventDefault();
      setFieldErrors((current) => ({ ...current, [field]: `${label} is required.` }));
    };
  }

  async function submit(event) {
    event.preventDefault();
    if (submittingRef.current || saving) return;
    setFieldErrors({});
    setFormError('');
    setExistingStudentId('');
    const errors = validateStudentFields(values, type === 'create', createRole);
    if (type === 'create' && values.password !== passwordConfirmation) {
      errors.passwordConfirmation = 'The passwords do not match.';
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    if (!departments.some((item) => String(item.id) === values.departmentId)) {
      setFieldErrors({ departmentId: 'Choose a valid department.' });
      return;
    }
    if (type === 'create' && createRole === 'student' && !years.some((item) => String(item.id) === values.registrationYearId && item.isActive)) {
      setFieldErrors({ registrationYearId: 'Choose a valid active year.' });
      return;
    }

    const submittedValues = {
      ...values,
      regionName: values.regionName.trim(),
      zoneName: values.zoneName.trim(),
      woredaName: values.woredaName.trim(),
    };
    submittingRef.current = true;
    try {
      const error = type === 'create'
        ? await onCreate(submittedValues, createRole)
        : await onSave(student.id, submittedValues, student.role);
      if (error?.details?.existingStudentId) {
        setExistingStudentId(error.details.existingStudentId);
        setFieldErrors(error.details.fieldErrors || {});
        setFormError(error.details.duplicateField === 'email'
          ? 'A student with this email address is already registered.'
          : 'A student with this mobile number is already registered.');
      } else if (error?.details?.fieldErrors) setFieldErrors(error.details.fieldErrors);
      else if (error) setFormError(error.message || 'Unable to save the student record.');
    } finally {
      submittingRef.current = false;
    }
  }

  return (
    <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section ref={dialogRef} className={`admin-modal${type === 'view' ? ' admin-student-details-modal' : ''}`} role="dialog" tabIndex="-1" aria-modal="true" aria-labelledby="admin-modal-title">
        <header>
          <div>
            {type !== 'view' && <small>{t(type === 'editAdmin' ? 'ADMINISTRATOR ACCOUNT' : 'STUDENT RECORD')}</small>}
            <h2 id="admin-modal-title">{t(type === 'view' ? 'Student Information' : type === 'create' ? 'Add User' : type === 'editAdmin' ? 'Edit Administrator' : 'Edit Student')}</h2>
          </div>
          <button className="admin-close" onClick={onClose} aria-label={t('Close dialog')} disabled={saving}><X size={19} /></button>
        </header>
        {modal.loading
          ? <p className="admin-student-detail-state"><span className="admin-spinner small" />{t('Loading student record…')}</p>
          : modal.error
            ? <div className="admin-student-detail-state" role="alert"><span>{t(modal.error)}</span><button type="button" className="admin-secondary" onClick={() => onLoadStudent(modal.studentId, type)}>{t('Retry')}</button></div>
            : type === 'view'
              ? <StudentInformationView
                student={student}
                onEdit={() => onEditStudent(student.id)}
                onClose={onClose}
              />
              : <form className="admin-edit-form" noValidate onSubmit={submit}>
                <label>{t('First Name')}<input value={values.firstName} onChange={(event) => update('firstName', event.target.value)} maxLength="80" required />{fieldErrors.firstName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.firstName)}</small>}</label>
                <label>{t('Middle Name')}<input value={values.middleName} onChange={(event) => update('middleName', event.target.value)} maxLength="80" required />{fieldErrors.middleName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.middleName)}</small>}</label>
                <label>{t('Last Name')}<input value={values.lastName} onChange={(event) => update('lastName', event.target.value)} maxLength="80" required />{fieldErrors.lastName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.lastName)}</small>}</label>
                <div className="admin-edit-new-fields">
                  <label>{t('Spiritual Name')}<input value={values.spiritualName} onChange={(event) => update('spiritualName', event.target.value.replace(/[^\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]/gu, ''))} maxLength="100" required={type === 'create' && createRole === 'student'} />{fieldErrors.spiritualName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.spiritualName)}</small>}</label>
                  <label>{t('Birth Year (E.C.)')}<input value={values.birthYear} onChange={(event) => update('birthYear', event.target.value.replace(/[^0-9]/g, '').slice(0, 4))} type="number" inputMode="numeric" step="1" required={type === 'create' && createRole === 'student'} />{fieldErrors.birthYear && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.birthYear)}</small>}</label>
                </div>
                <label>{t('Email')}<input type="email" value={values.email} onChange={(event) => update('email', event.target.value)} maxLength="254" />{fieldErrors.email && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.email)}</small>}</label>
                <label>{t('Mobile Number')}<input value={values.phoneNumber} onChange={(event) => update('phoneNumber', event.target.value.replace(/[^0-9]/g, '').slice(0, 10))} type="tel" inputMode="numeric" maxLength="10" required />{fieldErrors.phoneNumber && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.phoneNumber)}</small>}</label>
                <fieldset className="admin-gender-field" aria-invalid={Boolean(fieldErrors.gender)} aria-describedby={fieldErrors.gender ? 'admin-edit-gender-error' : undefined}>
                  <legend>{t('Gender')}</legend>
                  <div className="admin-gender-options">
                    {GENDER_OPTIONS.map(({ value }) => (
                      <label key={value}>
                        <input type="radio" name="gender" value={value} checked={values.gender === value} required onChange={(event) => update('gender', event.target.value)} />
                        {value}
                      </label>
                    ))}
                  </div>
                  {fieldErrors.gender && <small id="admin-edit-gender-error" className="admin-edit-field-error" role="alert">{t(fieldErrors.gender)}</small>}
                </fieldset>
                <label>{t('Department')}<Select value={values.departmentId} onChange={(value) => update('departmentId', value)} items={departments} placeholder="Select Department" disabled={!departments.length} aria-invalid={Boolean(fieldErrors.departmentId)} />{fieldErrors.departmentId && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.departmentId)}</small>}</label>
                {(type !== 'create' || createRole === 'student') && <label>{t('Year (E.C.)')}<Select value={values.registrationYearId} onChange={(value) => update('registrationYearId', value)} items={years.map((year) => ({ id: year.id, name: String(year.year), isActive: year.isActive }))} placeholder="Select Year" disabled={!years.length} allowInactive={type !== 'create'} aria-invalid={Boolean(fieldErrors.registrationYearId)} />{fieldErrors.registrationYearId && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.registrationYearId)}</small>}</label>}
                <label>{t('Year Level')}<select value={values.yearLevel} onChange={(event) => update('yearLevel', event.target.value)} aria-invalid={Boolean(fieldErrors.yearLevel)} required><option value="" disabled>{t('Select Year Level')}</option>{YEAR_LEVELS.map((level) => <option key={level} value={level}>{t(level)}</option>)}</select>{fieldErrors.yearLevel && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.yearLevel)}</small>}</label>
                <label>{t('Region')}<input value={values.regionName} onChange={(event) => update('regionName', event.target.value)} onInvalid={showRequiredLocationError('regionName', 'Region')} maxLength="100" required aria-invalid={Boolean(fieldErrors.regionName)} />{fieldErrors.regionName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.regionName)}</small>}</label>
                <label>{t('Zone')}<input value={values.zoneName} onChange={(event) => update('zoneName', event.target.value)} onInvalid={showRequiredLocationError('zoneName', 'Zone')} maxLength="100" required aria-invalid={Boolean(fieldErrors.zoneName)} />{fieldErrors.zoneName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.zoneName)}</small>}</label>
                <label>{t('Woreda')}<input value={values.woredaName} onChange={(event) => update('woredaName', event.target.value)} onInvalid={showRequiredLocationError('woredaName', 'Woreda')} maxLength="100" required aria-invalid={Boolean(fieldErrors.woredaName)} />{fieldErrors.woredaName && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.woredaName)}</small>}</label>
                {type === 'create' && <label>{t('Password')}<PasswordField name="password" label="Password" autoComplete="new-password" value={values.password} onChange={(event) => update('password', event.target.value)} minLength="8" required />{fieldErrors.password && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.password)}</small>}</label>}
                {type === 'create' && <label>{t('Confirm Password')}<PasswordField name="passwordConfirmation" label="Confirm Password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => { setPasswordConfirmation(event.target.value); setFieldErrors((current) => ({ ...current, passwordConfirmation: undefined })); }} minLength="8" required />{fieldErrors.passwordConfirmation && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.passwordConfirmation)}</small>}</label>}
                {type === 'create' && <label>{t('Account Status')}<select value={values.isActive ? 'active' : 'inactive'} onChange={(event) => update('isActive', event.target.value === 'active')}><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>}
                {type === 'edit' && <label>{t('Registration Status')}<select value={values.registrationStatus} onChange={(event) => update('registrationStatus', event.target.value)}><option value="Active">{t('Active')}</option><option value="Registered">{t('Registered')}</option><option value="Pending">{t('Pending')}</option><option value="Not Registered">{t('Not Registered')}</option></select>{fieldErrors.registrationStatus && <small className="admin-edit-field-error" role="alert">{t(fieldErrors.registrationStatus)}</small>}</label>}
                {formError && <p className="admin-form-error" role="alert">{t(formError)}</p>}
                {existingStudentId && <button type="button" className="admin-secondary" onClick={() => onLoadStudent(existingStudentId)}>{t('View existing student')}</button>}
                <div className="admin-modal-actions"><button type="button" className="admin-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button><button type="submit" className="admin-primary" disabled={saving}><Check size={16} />{saving ? t(type === 'create' ? 'Creating...' : 'Saving...') : type === 'create' ? t(createRole === 'admin' ? 'Create Admin Account' : 'Create Student Account') : t('Save Changes')}</button></div>
              </form>}
      </section>
    </div>
  );
}
