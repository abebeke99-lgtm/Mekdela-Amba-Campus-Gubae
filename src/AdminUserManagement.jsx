import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  GraduationCap,
  Pause,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import PasswordField from './components/PasswordField.jsx';
import StudentInformationView from './components/StudentInformationView.jsx';
import AccountActionsMenu from './components/AccountActionsMenu.jsx';
import { api } from './services/api.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import { passwordLengthError } from './utils/passwordValidation.js';
import { genderLabel } from './utils/studentFields.js';
import './admin-user-management.css';

const PAGE_SIZE = 10;

const SORTABLE_COLUMNS = [
  ['fullName', 'Full Name', 'firstName'],
  ['phoneNumber', 'Phone Number'],
  ['gender', 'Gender'],
  ['department', 'Department'],
  ['role', 'Role'],
  ['status', 'Account Status'],
  ['registrationDate', 'Registration Date'],
];

function formatDate(value, locale = 'en-US') {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(locale);
}

function UserValue({ value }) {
  const { t } = useTranslation();
  return value == null || value === '' ? t('Not provided') : value;
}

function userDisplayName(user) {
  const name = [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ').trim();
  return name || user.username || (user.role === 'admin' ? 'administrator' : 'student');
}

function SortHeader({ column, label, sortBy, sortOrder, onSort }) {
  const { t } = useTranslation();
  const active = sortBy === column;
  const Icon = sortOrder === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(column)}>
        {t(label)}{active && <Icon size={13} aria-hidden="true" />}
      </button>
    </th>
  );
}

export default function AdminUserManagement({
  departments,
  years = [],
  currentAdminId,
  refreshKey,
  onAddStudent,
  onEditUser,
  onDataChanged,
}) {
  const { t, language } = useTranslation();
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [gender, setGender] = useState('');
  const [year, setYear] = useState('');
  const [sortBy, setSortBy] = useState('registrationDate');
  const [sortOrder, setSortOrder] = useState('desc');
  const [retryKey, setRetryKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [pendingAction, setPendingAction] = useState('');
  const pendingActionRef = useRef('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [passwordUser, setPasswordUser] = useState(null);
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [selectedUsers, setSelectedUsers] = useState(() => new Map());
  const [confirmation, setConfirmation] = useState(null);
  const selectableUsers = users.filter((user) => (
    !user.isProtected && !(user.role === 'admin' && user.id === currentAdminId)
  ));

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      Promise.all([
        api.adminUserSummary(controller.signal),
        api.users({
          page,
          pageSize: PAGE_SIZE,
          search,
          role,
          status,
          departmentId,
          gender,
          year,
          sortBy,
          sortOrder,
          signal: controller.signal,
        }),
      ])
        .then(([nextSummary, result]) => {
          if (controller.signal.aborted) return;
          setSummary(nextSummary);
          setUsers(result.items);
          setTotal(result.total);
        })
        .catch((requestError) => {
          if (requestError?.name !== 'AbortError') setError(requestError?.message || 'Unable to load users.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, search ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [page, search, role, status, departmentId, gender, year, sortBy, sortOrder, refreshKey, retryKey]);

  function updateFilter(setter, value) {
    setter(value);
    setPage(1);
    setNotice(null);
  }

  function selectPageUsers(checked) {
    setSelectedUsers((current) => {
      const next = new Map(current);
      for (const user of users) {
        if (user.isProtected || (user.role === 'admin' && user.id === currentAdminId)) continue;
        const userKey = `${user.role}:${user.id}`;
        if (checked) next.set(userKey, user);
        else next.delete(userKey);
      }
      return next;
    });
  }

  function clearFilters() {
    setSearch('');
    setRole('');
    setStatus('');
    setDepartmentId('');
    setGender('');
    setYear('');
    setPage(1);
    setNotice(null);
  }

  function beginAction(key) {
    if (pendingActionRef.current) return false;
    pendingActionRef.current = key;
    setPendingAction(key);
    return true;
  }

  function finishAction(key) {
    if (pendingActionRef.current !== key) return;
    pendingActionRef.current = '';
    setPendingAction('');
  }

  function sort(column) {
    const selected = SORTABLE_COLUMNS.find(([key]) => key === column);
    if (!selected) return;
    const apiColumn = selected[2] || selected[0];
    if (sortBy === apiColumn) setSortOrder((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(apiColumn);
      setSortOrder('asc');
    }
    setPage(1);
  }

  async function viewUser(user) {
    if (pendingActionRef.current) return;
    const key = `${user.role}:${user.id}`;
    if (!beginAction(key)) return;
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      const result = await api.userDetails(user.role, user.id);
      setDetail(result.user);
    } catch (requestError) {
      setDetailError(requestError?.message || 'Unable to load user details.');
    } finally {
      setDetailLoading(false);
      finishAction(key);
    }
  }

  function toggleUser(user) {
    if (pendingActionRef.current) return;
    const nextActive = !user.isActive;
    if (user.isProtected && !nextActive) return;
    const verb = nextActive ? 'activate' : 'deactivate';
    setConfirmation({
      title: nextActive ? 'Activate account?' : 'Deactivate account?',
      message: 'Are you sure you want to {action} {name}’s account?',
      values: { action: t(verb), name: userDisplayName(user) },
      run: () => changeUserStatus(user, nextActive),
    });
  }

  async function changeUserStatus(user, nextActive) {
    if (pendingActionRef.current) return;
    const displayName = userDisplayName(user);
    const verb = nextActive ? 'activate' : 'deactivate';
    const key = `${user.role}:${user.id}`;
    if (!beginAction(key)) return;
    setNotice(null);
    setError('');
    try {
      await api.setUserStatus(user.role, user.id, nextActive);
      setNotice({ type: 'success', text: '{name}’s account is now {status}.', values: { name: displayName, status: nextActive ? 'Active' : 'Inactive' } });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError?.message || t('Unable to {action} this account.', { action: t(verb) }) });
    } finally {
      finishAction(key);
    }
  }

  function openPasswordReset(user) {
    setPasswordUser(user);
    setPassword('');
    setPasswordConfirmation('');
    setDialogError('');
  }

  async function resetPassword(event) {
    event.preventDefault();
    if (!passwordUser || pendingActionRef.current) return;
    const passwordError = passwordLengthError(password);
    if (passwordError) {
      setDialogError(passwordError);
      return;
    }
    if (password !== passwordConfirmation) {
      setDialogError('The passwords do not match.');
      return;
    }
    setConfirmation({
      title: 'Reset password?',
      message: 'Reset the password for {name}? Their active sessions will be signed out.',
      values: { name: userDisplayName(passwordUser) },
      run: () => performPasswordReset(),
    });
  }

  async function performPasswordReset() {
    if (!passwordUser || pendingActionRef.current) return;
    const key = `${passwordUser.role}:${passwordUser.id}`;
    if (!beginAction(key)) return;
    setDialogError('');
    try {
      const result = await api.resetUserPassword(passwordUser.role, passwordUser.id, password);
      setPasswordUser(null);
      setPassword('');
      setPasswordConfirmation('');
      setNotice({ type: 'success', text: result.message || 'Password reset. The user must sign in again.' });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setDialogError(requestError?.message || 'Unable to reset the password.');
    } finally {
      finishAction(key);
    }
  }

  async function deleteUser(user) {
    if (pendingActionRef.current) return;
    if (user.isProtected) return;
    setConfirmation({
      title: 'Delete account?',
      message: 'Delete {name}’s account and student record? This cannot be undone.',
      values: { name: userDisplayName(user) },
      danger: true,
      run: () => performDeleteUser(user),
    });
  }

  async function performDeleteUser(user) {
    if (pendingActionRef.current) return;
    const key = `${user.role}:${user.id}`;
    if (!beginAction(key)) return;
    setNotice(null);
    setError('');
    try {
      await api.deleteUser(user.role, user.id);
      setSelectedUsers((current) => {
        const next = new Map(current);
        next.delete(`${user.role}:${user.id}`);
        return next;
      });
      if (users.length === 1 && page > 1) setPage((value) => value - 1);
      setNotice({ type: 'success', text: 'User account deleted.' });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError?.message || 'Unable to delete this account.' });
    } finally {
      finishAction(key);
    }
  }

  function runBulkAction(action) {
    if (!selectedUsers.size || pendingActionRef.current) return;
    const selected = [...selectedUsers.values()];
    const messages = {
      activate: { title: 'Activate selected users?', message: 'Activate {count} selected accounts?' },
      deactivate: { title: 'Deactivate selected users?', message: 'Deactivate {count} selected accounts?' },
      delete: { title: 'Delete selected users?', message: 'Delete {count} selected accounts? This cannot be undone.', danger: true },
    };
    const prompt = messages[action];
    setConfirmation({
      ...prompt,
      values: { count: selected.length },
      run: () => performBulkAction(action, selected),
    });
  }

  async function performBulkAction(action, selected) {
    const key = `bulk:${action}`;
    if (!beginAction(key)) return;
    setNotice(null);
    setError('');
    try {
      const result = await api.bulkUserAction(action, selected.map(({ role: userRole, id }) => ({ role: userRole, id })));
      setSelectedUsers(new Map());
      if (action === 'delete') setPage((value) => Math.max(1, Math.min(value, Math.ceil(Math.max(0, total - result.count) / PAGE_SIZE) || 1)));
      setNotice({ type: 'success', text: '{count} user accounts {action}.', values: { count: result.count, action: action === 'delete' ? 'deleted' : `${action}d` } });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError?.message || 'Unable to update the selected accounts.' });
    } finally {
      finishAction(key);
    }
  }

  async function confirmAction() {
    const action = confirmation;
    setConfirmation(null);
    if (action?.run) await action.run();
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayStart = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const displayEnd = Math.min(page * PAGE_SIZE, total);
  const noticeValues = notice?.values
    ? { ...notice.values, ...(notice.values.status ? { status: t(notice.values.status) } : {}) }
    : undefined;

  return (
    <div className="admin-page-content admin-users-page">
      <section className="admin-page-intro admin-users-page-actions">
        <div className="admin-users-title">
          <span><Users size={22} /></span>
          <div><h1>{t('User Management')}</h1><p>{t('Manage System Users Efficiently')}</p></div>
        </div>
        <button className="admin-primary admin-users-add" type="button" onClick={onAddStudent}>
          <Plus size={16} /> {t('Add User')}
        </button>
      </section>

      {notice && <div className={`admin-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{t(notice.text, noticeValues)}</span><button aria-label={t('Dismiss message')} onClick={() => setNotice(null)}><X size={15} /></button></div>}

      <section className="admin-users-summary" aria-label={t('User account statistics')}>
        <SummaryCard label={t('Total Users')} value={summary?.totalUsers} icon={Users} tone="blue" loading={loading && !summary} />
        <SummaryCard label={t('Total Students')} value={summary?.totalStudents} icon={GraduationCap} tone="orange" loading={loading && !summary} />
        <SummaryCard label={t('Active Users')} value={summary?.activeUsers} icon={UserCheck} tone="green" loading={loading && !summary} />
        <SummaryCard label={t('Inactive Users')} value={summary?.inactiveUsers} icon={UserX} tone="navy" loading={loading && !summary} />
      </section>

      <section className="admin-users-table-section" aria-labelledby="admin-users-table-title">
        <header className="admin-users-table-heading">
          <div><h2 id="admin-users-table-title">{t('Accounts')}</h2></div>
          <span className="admin-total-badge">{total.toLocaleString()} {t('users')}</span>
        </header>
        <div className="admin-users-toolbar">
          <label className="admin-users-search"><Search size={16} /><input value={search} onChange={(event) => updateFilter(setSearch, event.target.value)} placeholder={t('Search name, email, username, phone, or gender')} aria-label={t('Search users')} /></label>
          <label><span>{t('Role')}</span><select value={role} onChange={(event) => updateFilter(setRole, event.target.value)}><option value="">{t('All roles')}</option><option value="admin">{t('Admin')}</option><option value="student">{t('Student')}</option></select></label>
          <label><span>{t('Status')}</span><select value={status} onChange={(event) => updateFilter(setStatus, event.target.value)}><option value="">{t('All statuses')}</option><option value="active">{t('Active')}</option><option value="inactive">{t('Inactive')}</option></select></label>
          <label><span>{t('Department')}</span><select value={departmentId} onChange={(event) => updateFilter(setDepartmentId, event.target.value)}><option value="">{t('All departments')}</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
          <label><span>{t('Gender')}</span><select value={gender} onChange={(event) => updateFilter(setGender, event.target.value)}><option value="">{t('All Genders')}</option><option value="M">{t('Male')}</option><option value="F">{t('Female')}</option></select></label>
          <label><span>{t('Year (E.C.)')}</span><select value={year} onChange={(event) => updateFilter(setYear, event.target.value)}><option value="">{t('All Years')}</option>{years.map((item) => <option key={item.id} value={String(item.year)}>{item.year}</option>)}</select></label>
          <button className="admin-secondary admin-users-clear" type="button" onClick={clearFilters}>{t('Clear Filters')}</button>
        </div>

        <div className="admin-users-mobile-controls">
          <label className="admin-users-mobile-select-all"><input type="checkbox" aria-label={t('Select all users on this page')} checked={selectableUsers.length > 0 && selectableUsers.every((user) => selectedUsers.has(`${user.role}:${user.id}`))} disabled={selectableUsers.length === 0} onChange={(event) => selectPageUsers(event.target.checked)} />{t('Select all on this page')}</label>
          <label className="admin-users-mobile-sort">
            <span>{t('Sort by')}</span>
            <select
              value={SORTABLE_COLUMNS.find(([column, , apiColumn = column]) => (apiColumn || column) === sortBy)?.[0] || SORTABLE_COLUMNS[0][0]}
              onChange={(event) => sort(event.target.value)}
            >
              {SORTABLE_COLUMNS.map(([column, label]) => <option key={column} value={column}>{t(label)}</option>)}
            </select>
            <button type="button" onClick={() => sort(SORTABLE_COLUMNS.find(([column, , apiColumn = column]) => (apiColumn || column) === sortBy)?.[0] || SORTABLE_COLUMNS[0][0])}>
              {t(sortOrder === 'asc' ? 'Ascending' : 'Descending')}
            </button>
          </label>
        </div>

        {selectedUsers.size > 0 && <div className="admin-users-bulk-toolbar" role="region" aria-label={t('Bulk user actions')}>
          <strong>{t('{count} selected', { count: selectedUsers.size })}</strong>
          <div>
            <button type="button" className="admin-users-bulk-activate" disabled={Boolean(pendingAction)} onClick={() => runBulkAction('activate')}><Check size={16} />{t('Activate Selected')}</button>
            <button type="button" className="admin-users-bulk-deactivate" disabled={Boolean(pendingAction)} onClick={() => runBulkAction('deactivate')}><Pause size={16} />{t('Deactivate Selected')}</button>
          </div>
        </div>}

        {error && <div className="admin-users-error" role="alert"><span>{t(error)}</span><button className="admin-secondary" type="button" onClick={() => setRetryKey((value) => value + 1)}><RotateCcw size={14} /> {t('Retry')}</button></div>}

        <div className="admin-users-table-scroll">
          <table className="admin-users-table">
            <thead>
              <tr>
                <th><input type="checkbox" aria-label={t('Select all users on this page')} checked={selectableUsers.length > 0 && selectableUsers.every((user) => selectedUsers.has(`${user.role}:${user.id}`))} disabled={selectableUsers.length === 0} onChange={(event) => selectPageUsers(event.target.checked)} /></th>
                <th>{t('No.')}</th>
                {SORTABLE_COLUMNS.map(([column, label, apiColumn = column]) => <SortHeader key={column} column={column} label={label} sortBy={sortBy === apiColumn ? column : sortBy} sortOrder={sortOrder} onSort={sort} />)}
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && users.length === 0 && <tr><td colSpan="10" className="admin-users-message"><span className="admin-spinner small" />{t('Loading users…')}</td></tr>}
              {!loading && !error && users.length === 0 && <tr><td colSpan="10" className="admin-users-empty"><Users size={22} /><strong>{t('No users found')}</strong><span>{t('Try changing the search or filters.')}</span></td></tr>}
              {users.map((user, index) => {
                const key = `${user.role}:${user.id}`;
                const busy = Boolean(pendingAction);
                const cannotSelect = user.isProtected || (user.role === 'admin' && user.id === currentAdminId);
                const displayName = userDisplayName(user);
                const waitingTitle = 'Wait for the current account action to finish.';
                const viewDescription = user.role === 'student' ? 'View student information.' : 'View administrator details.';
                const editDescription = user.role === 'student' ? 'Edit this student record.' : 'Edit this administrator profile.';
                return (
                  <tr key={key} className="admin-users-data-row">
                    <td data-label={t('Select')}><input type="checkbox" aria-label={t('Select {name}', { name: displayName })} title={cannotSelect ? t('This account is protected from bulk actions.') : undefined} disabled={cannotSelect} checked={selectedUsers.has(key)} onChange={(event) => setSelectedUsers((current) => {
                      const next = new Map(current);
                      if (event.target.checked) next.set(key, user);
                      else next.delete(key);
                      return next;
                    })} /></td>
                    <td data-label={t('No.')}>{displayStart + index}</td>
                    <td data-label={t('Full Name')} title={displayName}><UserValue value={[user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ') || user.username || null} /></td>
                    <td data-label={t('Phone Number')}><UserValue value={user.phoneNumber} /></td>
                    <td data-label={t('Gender')}><UserValue value={t(genderLabel(user.gender))} /></td>
                    <td data-label={t('Department')} title={user.department || ''}><UserValue value={user.department} /></td>
                    <td data-label={t('Role')}><span className={`admin-user-role ${user.role}`}>{t(user.role === 'admin' ? 'Admin' : 'Student')}</span></td>
                    <td data-label={t('Status')}><span className={`admin-user-status ${user.isActive ? 'active' : 'inactive'}`}>{t(user.isActive ? 'Active' : 'Inactive')}</span></td>
                    <td data-label={t('Registration Date')}>{formatDate(user.registrationDate, language === 'am' ? 'am-ET' : 'en-US')}</td>
                    <td data-label={t('Actions')}><div className="admin-user-actions">
                      <button type="button" className="view-button" aria-label={t('View {type} for {name}', { type: t(user.role === 'student' ? 'student information' : 'administrator details'), name: displayName })} title={t(busy ? waitingTitle : viewDescription)} disabled={busy} onClick={() => viewUser(user)}><Eye size={17} strokeWidth={2.8} /><span>{t('View')}</span></button>
                      <button type="button" aria-label={t('Edit {type} for {name}', { type: t(user.role === 'student' ? 'student record' : 'administrator profile'), name: displayName })} title={t(busy ? waitingTitle : editDescription)} disabled={busy} onClick={() => onEditUser(user)}><Pencil strokeWidth={2.6} /></button>
                      <button type="button" aria-label={t('Reset password for {name}', { name: displayName })} title={t(busy ? waitingTitle : 'Reset this account password.')} disabled={busy} onClick={() => openPasswordReset(user)}><RotateCcw strokeWidth={2.6} /></button>
                      <AccountActionsMenu
                        account={{ ...user, name: displayName }}
                        disabled={busy}
                        onActivate={() => toggleUser(user)}
                        onDeactivate={() => toggleUser(user)}
                        onDelete={() => deleteUser(user)}
                      />
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <footer className="admin-users-pagination">
          <span>{t('Showing')} <strong>{displayStart}–{displayEnd}</strong> {t('of')} <strong>{total}</strong> {t('users')}</span>
          <div>
            <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading}>{t('Previous')}</button>
            <span>{t('Page')} {page} {t('of')} {pageCount}</span>
            <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount || loading}>{t('Next')}</button>
          </div>
        </footer>
      </section>

      {detailLoading && <div className="admin-modal-backdrop"><section className="admin-modal admin-user-modal-loading" role="dialog" aria-modal="true" aria-label={t('Loading user details')}><span className="admin-spinner" /> {t('Loading user details…')}</section></div>}
      {detailError && <div className="admin-modal-backdrop"><section className="admin-modal" role="alertdialog" aria-modal="true" aria-label={t('Unable to load user details')}><p className="admin-form-error">{t(detailError)}</p><div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setDetailError('')}>{t('Close')}</button></div></section></div>}
      {detail && <UserDetailsModal user={detail} onClose={() => setDetail(null)} onEditUser={onEditUser} />}
      {passwordUser && <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pendingAction) setPasswordUser(null); }}><section className="admin-modal admin-user-edit-modal" role="dialog" aria-modal="true" aria-labelledby="admin-password-reset-title">
        <header><div><small>{t('SECURE ACCOUNT ACTION')}</small><h2 id="admin-password-reset-title">{t('Reset Password')}</h2></div><button className="admin-close" type="button" aria-label={t('Close dialog')} disabled={Boolean(pendingAction)} onClick={() => setPasswordUser(null)}><X size={19} /></button></header>
        <form className="admin-edit-form" onSubmit={resetPassword}>
          <p className="admin-user-reset-note">{t('Set a temporary password with at least 8 characters and no more than 72 UTF-8 bytes. It will be hashed, active sessions will be revoked, and the password will not be shown again after saving. Share it through a trusted channel.')}</p>
          <label>{t('Temporary password')}<PasswordField name="temporaryPassword" label="Temporary password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></label>
          <label>{t('Confirm temporary password')}<PasswordField name="passwordConfirmation" label="Confirm temporary password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} minLength={8} required /></label>
          {dialogError && <p className="admin-form-error" role="alert">{t(dialogError)}</p>}
          <div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setPasswordUser(null)} disabled={Boolean(pendingAction)}>{t('Cancel')}</button><button className="admin-primary" type="submit" disabled={Boolean(pendingAction)}>{pendingAction ? t('Resetting…') : t('Reset Password')}</button></div>
        </form>
      </section></div>}
      {confirmation && <div className="admin-modal-backdrop admin-users-confirm-backdrop"><section className="admin-modal admin-users-confirm" role="alertdialog" aria-modal="true" aria-labelledby="admin-users-confirm-title" aria-describedby="admin-users-confirm-message">
        <header><div><small>{t('CONFIRM ACCOUNT ACTION')}</small><h2 id="admin-users-confirm-title">{t(confirmation.title)}</h2></div><button className="admin-close" type="button" aria-label={t('Cancel')} onClick={() => setConfirmation(null)}><X size={19} /></button></header>
        <p id="admin-users-confirm-message">{t(confirmation.message, confirmation.values)}</p>
        <div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setConfirmation(null)}>{t('Cancel')}</button><button className={confirmation.danger ? 'admin-users-confirm-danger' : 'admin-primary'} type="button" onClick={confirmAction}>{t('Confirm')}</button></div>
      </section></div>}
    </div>
  );
}

function SummaryCard({ label, value, icon: Icon, tone, loading }) {
  return <article className={`admin-stat-card ${tone}`}><span><Icon size={25} /></span><div><strong>{loading || value == null ? '—' : Number(value).toLocaleString()}</strong><small>{label}</small></div></article>;
}

function UserDetailsModal({ user, onClose, onEditUser }) {
  const { t, language } = useTranslation();
  const isStudent = user.role === 'student';
  return <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-modal admin-user-details-modal" role="dialog" aria-modal="true" aria-labelledby="admin-user-details-title">
    <header><div><small>{t(isStudent ? 'STUDENT ACCOUNT' : 'ADMINISTRATOR ACCOUNT')}</small><h2 id="admin-user-details-title">{t(isStudent ? 'Student Information' : 'User Details')}</h2></div><button className="admin-close" type="button" aria-label={t('Close details')} title={t('Close details')} onClick={onClose}><X size={19} /></button></header>
    {isStudent ? (
      <StudentInformationView
        student={user}
        onEdit={() => { onClose(); onEditUser(user); }}
        onClose={onClose}
      />
    ) : <div className="admin-detail-grid">
      <>
        <div className="admin-user-image-detail">
          <span>{t('Profile Image')}</span>
          {user.avatarUrl
            ? <img src={api.assetUrl(user.avatarUrl)} alt={t('Profile image for {name}', { name: userDisplayName(user) })} />
            : <strong>{t('Not provided')}</strong>}
        </div>
        <Detail label="Role" value={t('Admin')} />
        <Detail label="First Name" value={user.firstName} />
        <Detail label="Middle Name" value={user.middleName} />
        <Detail label="Last Name" value={user.lastName} />
        <Detail label="Username" value={user.username} />
        <Detail label="Gender" value={t(genderLabel(user.gender))} />
        <Detail label="Mobile Number" value={user.phoneNumber} />
        <Detail label="Email" value={user.email} />
        <Detail label="Department" value={user.department?.name || user.departmentName} />
        <Detail label="Academic Year (E.C.)" value={user.registrationYear} />
        <Detail label="Year Level" value={t(user.yearLevel || '')} />
        <Detail label="Batch / Section" value={user.batchSection} />
        <Detail label="Region" value={user.region?.name || user.regionName} />
        <Detail label="Zone" value={user.zone?.name || user.zoneName} />
        <Detail label="Woreda" value={user.woreda?.name || user.woredaName} />
        <Detail label="Account Status" value={t(user.isActive ? 'Active' : 'Inactive')} />
        <Detail label="Registration Date" value={formatDate(user.registrationDate, language === 'am' ? 'am-ET' : 'en-US')} />
        <Detail label="Last Updated" value={formatDate(user.updatedAt, language === 'am' ? 'am-ET' : 'en-US')} />
        {user.isProtected && <Detail label="Account Protection" value={t('Initial Admin — protected')} />}
      </>
    </div>}
    {!isStudent && <footer className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={onClose}>{t('Close')}</button></footer>}
  </section></div>;
}

function Detail({ label, value }) {
  const { t } = useTranslation();
  return <div><span>{t(label)}</span><strong>{value == null || value === '' ? t('Not provided') : value}</strong></div>;
}
