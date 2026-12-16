import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  GraduationCap,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import './admin-user-management.css';

const PAGE_SIZE = 10;

const SORTABLE_COLUMNS = [
  ['id', 'User ID'],
  ['firstName', 'First Name'],
  ['lastName', 'Last Name'],
  ['username', 'Username'],
  ['phoneNumber', 'Phone Number'],
  ['department', 'Department'],
  ['role', 'Role'],
  ['status', 'Account Status'],
  ['registrationDate', 'Registration Date'],
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

function UserValue({ value }) {
  return value == null || value === '' ? '—' : value;
}

function SortHeader({ column, label, sortBy, sortOrder, onSort }) {
  const active = sortBy === column;
  const Icon = sortOrder === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(column)}>
        {label}{active && <Icon size={13} aria-hidden="true" />}
      </button>
    </th>
  );
}

export default function AdminUserManagement({
  departments,
  refreshKey,
  onAddStudent,
  onEditStudent,
  onDataChanged,
}) {
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [sortBy, setSortBy] = useState('registrationDate');
  const [sortOrder, setSortOrder] = useState('desc');
  const [retryKey, setRetryKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [pendingAction, setPendingAction] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [username, setUsername] = useState('');
  const [passwordUser, setPasswordUser] = useState(null);
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [dialogError, setDialogError] = useState('');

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
  }, [page, search, role, status, departmentId, sortBy, sortOrder, refreshKey, retryKey]);

  function updateFilter(setter, value) {
    setter(value);
    setPage(1);
    setNotice(null);
  }

  function sort(column) {
    if (!SORTABLE_COLUMNS.some(([key]) => key === column)) return;
    if (sortBy === column) setSortOrder((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(column);
      setSortOrder('asc');
    }
    setPage(1);
  }

  async function viewUser(user) {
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
    }
  }

  async function toggleUser(user) {
    const nextActive = !user.isActive;
    if (user.isProtected && !nextActive) return;
    const verb = nextActive ? 'activate' : 'deactivate';
    const displayName = user.firstName || user.username || user.id;
    if (!window.confirm(`Are you sure you want to ${verb} ${displayName}'s account?`)) return;
    const key = `${user.role}:${user.id}`;
    setPendingAction(key);
    setNotice(null);
    setError('');
    try {
      await api.setUserStatus(user.role, user.id, nextActive);
      setNotice({ type: 'success', text: `${displayName}'s account is now ${nextActive ? 'active' : 'inactive'}.` });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError?.message || `Unable to ${verb} this account.` });
    } finally {
      setPendingAction('');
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
    if (password.length < 4 || password.length > 8) {
      setDialogError('Temporary password must be 4 to 8 characters.');
      return;
    }
    if (password !== passwordConfirmation) {
      setDialogError('The passwords do not match.');
      return;
    }
    const key = `${passwordUser.role}:${passwordUser.id}`;
    setPendingAction(key);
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
      setPendingAction('');
    }
  }

  async function updateAdminUsername(event) {
    event.preventDefault();
    if (!editingAdmin || !username.trim()) {
      setDialogError('Enter a username.');
      return;
    }
    const key = `admin:${editingAdmin.id}`;
    setPendingAction(key);
    setDialogError('');
    try {
      await api.updateAdminUser(editingAdmin.id, { username: username.trim() });
      setEditingAdmin(null);
      setNotice({ type: 'success', text: 'Administrator username updated.' });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setDialogError(requestError?.message || 'Unable to update the username.');
    } finally {
      setPendingAction('');
    }
  }

  async function deleteUser(user) {
    if (user.isProtected) return;
    const displayName = user.firstName
      ? `${user.firstName} ${user.lastName || ''}`.trim()
      : user.username;
    if (!window.confirm(`Delete ${displayName}'s account and student record? This cannot be undone.`)) return;
    const key = `${user.role}:${user.id}`;
    setPendingAction(key);
    setNotice(null);
    setError('');
    try {
      await api.deleteUser(user.role, user.id);
      if (users.length === 1 && page > 1) setPage((value) => value - 1);
      setNotice({ type: 'success', text: 'User account deleted.' });
      onDataChanged();
      setRetryKey((value) => value + 1);
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError?.message || 'Unable to delete this account.' });
    } finally {
      setPendingAction('');
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayStart = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const displayEnd = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="admin-page-content admin-users-page">
      <section className="admin-page-intro">
        <div>
          <p>WORKSPACE | ACCESS</p>
          <h1>User Management</h1>
          <span>Review and manage university accounts.</span>
        </div>
        <button className="admin-primary admin-users-add" type="button" onClick={onAddStudent}>
          <Plus size={16} /> Add Student
        </button>
      </section>

      {notice && <div className={`admin-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}><span>{notice.text}</span><button aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={15} /></button></div>}

      <section className="admin-users-summary" aria-label="User account statistics">
        <SummaryCard label="Total Users" value={summary?.totalUsers} icon={Users} tone="blue" loading={loading && !summary} />
        <SummaryCard label="Total Students" value={summary?.totalStudents} icon={GraduationCap} tone="orange" loading={loading && !summary} />
        <SummaryCard label="Active Users" value={summary?.activeUsers} icon={UserCheck} tone="green" loading={loading && !summary} />
        <SummaryCard label="Inactive Users" value={summary?.inactiveUsers} icon={UserX} tone="navy" loading={loading && !summary} />
      </section>

      <section className="admin-users-table-section" aria-labelledby="admin-users-table-title">
        <header className="admin-users-table-heading">
          <div><h2 id="admin-users-table-title">Accounts</h2><p>Search, filter, and manage student and administrator accounts.</p></div>
          <span className="admin-total-badge">{total.toLocaleString()} users</span>
        </header>
        <div className="admin-users-toolbar">
          <label className="admin-users-search"><Search size={16} /><input value={search} onChange={(event) => updateFilter(setSearch, event.target.value)} placeholder="Search name, username, or phone" aria-label="Search users" /></label>
          <label><span>Role</span><select value={role} onChange={(event) => updateFilter(setRole, event.target.value)}><option value="">All roles</option><option value="admin">Admin</option><option value="student">Student</option></select></label>
          <label><span>Status</span><select value={status} onChange={(event) => updateFilter(setStatus, event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          <label><span>Department</span><select value={departmentId} onChange={(event) => updateFilter(setDepartmentId, event.target.value)}><option value="">All departments</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
        </div>

        {error && <div className="admin-users-error" role="alert"><span>{error}</span><button className="admin-secondary" type="button" onClick={() => setRetryKey((value) => value + 1)}><RotateCcw size={14} /> Retry</button></div>}

        <div className="admin-users-table-scroll">
          <table className="admin-users-table">
            <thead>
              <tr>
                {SORTABLE_COLUMNS.map(([column, label]) => <SortHeader key={column} column={column} label={label} sortBy={sortBy} sortOrder={sortOrder} onSort={sort} />)}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && users.length === 0 && <tr><td colSpan="10" className="admin-users-message"><span className="admin-spinner small" />Loading users…</td></tr>}
              {!loading && !error && users.length === 0 && <tr><td colSpan="10" className="admin-users-empty"><Users size={22} /><strong>No users found</strong><span>Try changing the search or filters.</span></td></tr>}
              {users.map((user) => {
                const key = `${user.role}:${user.id}`;
                const busy = pendingAction === key;
                const isProtected = Boolean(user.isProtected);
                return (
                  <tr key={key}>
                    <td className="admin-user-id" title={user.id}>{user.id}</td>
                    <td><UserValue value={user.firstName} /></td>
                    <td><UserValue value={user.lastName} /></td>
                    <td><UserValue value={user.username} /></td>
                    <td><UserValue value={user.phoneNumber} /></td>
                    <td><UserValue value={user.department} /></td>
                    <td><span className={`admin-user-role ${user.role}`}>{user.role === 'admin' ? 'Admin' : 'Student'}</span></td>
                    <td><span className={`admin-user-status ${user.isActive ? 'active' : 'inactive'}`}>{user.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td>{formatDate(user.registrationDate)}</td>
                    <td><div className="admin-user-actions">
                      <button type="button" aria-label={`View ${user.username || 'user'} details`} title="View details" onClick={() => viewUser(user)}><Eye size={15} /></button>
                      <button type="button" aria-label={`Edit ${user.username || 'user'}`} title="Edit user" onClick={() => user.role === 'student' ? onEditStudent(user) : (setEditingAdmin(user), setUsername(user.username || ''), setDialogError(''))}><Pencil size={15} /></button>
                      <button type="button" aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} ${user.username || 'user'}`} title={isProtected && user.isActive ? 'Initial Admin is protected' : user.isActive ? 'Deactivate account' : 'Activate account'} disabled={busy || (isProtected && user.isActive)} onClick={() => toggleUser(user)}>{user.isActive ? <UserX size={15} /> : <UserCheck size={15} />}</button>
                      <button type="button" aria-label={`Reset password for ${user.username || 'user'}`} title="Reset password" disabled={busy} onClick={() => openPasswordReset(user)}><RotateCcw size={15} /></button>
                      <button type="button" className="delete" aria-label={`Delete ${user.username || 'user'}`} title={isProtected ? 'Initial Admin is protected' : 'Delete account'} disabled={busy || isProtected} onClick={() => deleteUser(user)}><X size={15} /></button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <footer className="admin-users-pagination">
          <span>Showing <strong>{displayStart}–{displayEnd}</strong> of <strong>{total}</strong> users</span>
          <div>
            <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading}>Previous</button>
            <span>Page {page} of {pageCount}</span>
            <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount || loading}>Next</button>
          </div>
        </footer>
      </section>

      {detailLoading && <div className="admin-modal-backdrop"><section className="admin-modal admin-user-modal-loading" role="dialog" aria-modal="true" aria-label="Loading user details"><span className="admin-spinner" /> Loading user details…</section></div>}
      {detailError && <div className="admin-modal-backdrop"><section className="admin-modal" role="alertdialog" aria-modal="true" aria-label="Unable to load user details"><p className="admin-form-error">{detailError}</p><div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setDetailError('')}>Close</button></div></section></div>}
      {detail && <UserDetailsModal user={detail} onClose={() => setDetail(null)} />}
      {editingAdmin && <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pendingAction) setEditingAdmin(null); }}><section className="admin-modal admin-user-edit-modal" role="dialog" aria-modal="true" aria-labelledby="admin-user-edit-title">
        <header><div><small>ADMINISTRATOR ACCOUNT</small><h2 id="admin-user-edit-title">Edit Username</h2></div><button className="admin-close" type="button" aria-label="Close dialog" disabled={Boolean(pendingAction)} onClick={() => setEditingAdmin(null)}><X size={19} /></button></header>
        <form className="admin-edit-form" onSubmit={updateAdminUsername}>
          <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} maxLength={80} required /></label>
          {dialogError && <p className="admin-form-error" role="alert">{dialogError}</p>}
          <div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setEditingAdmin(null)} disabled={Boolean(pendingAction)}>Cancel</button><button className="admin-primary" type="submit" disabled={Boolean(pendingAction) || !username.trim()}>{pendingAction ? 'Saving…' : 'Save Username'}</button></div>
        </form>
      </section></div>}
      {passwordUser && <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pendingAction) setPasswordUser(null); }}><section className="admin-modal admin-user-edit-modal" role="dialog" aria-modal="true" aria-labelledby="admin-password-reset-title">
        <header><div><small>SECURE ACCOUNT ACTION</small><h2 id="admin-password-reset-title">Reset Password</h2></div><button className="admin-close" type="button" aria-label="Close dialog" disabled={Boolean(pendingAction)} onClick={() => setPasswordUser(null)}><X size={19} /></button></header>
        <form className="admin-edit-form" onSubmit={resetPassword}>
          <p className="admin-user-reset-note">Set a temporary 4–8 character password. It will be hashed, active sessions will be revoked, and the password will not be shown again after saving. Share it through a trusted channel.</p>
          <label>Temporary password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={4} maxLength={8} required /></label>
          <label>Confirm temporary password<input type="password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} minLength={4} maxLength={8} required /></label>
          {dialogError && <p className="admin-form-error" role="alert">{dialogError}</p>}
          <div className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={() => setPasswordUser(null)} disabled={Boolean(pendingAction)}>Cancel</button><button className="admin-primary" type="submit" disabled={Boolean(pendingAction)}>{pendingAction ? 'Resetting…' : 'Reset Password'}</button></div>
        </form>
      </section></div>}
    </div>
  );
}

function SummaryCard({ label, value, icon: Icon, tone, loading }) {
  return <article className={`admin-stat-card ${tone}`}><span><Icon size={25} /></span><div><strong>{loading || value == null ? '—' : Number(value).toLocaleString()}</strong><small>{label}</small></div></article>;
}

function UserDetailsModal({ user, onClose }) {
  return <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-modal admin-user-details-modal" role="dialog" aria-modal="true" aria-labelledby="admin-user-details-title">
    <header><div><small>{user.role === 'admin' ? 'ADMINISTRATOR ACCOUNT' : 'STUDENT ACCOUNT'}</small><h2 id="admin-user-details-title">User Details</h2></div><button className="admin-close" type="button" aria-label="Close details" onClick={onClose}><X size={19} /></button></header>
    <div className="admin-detail-grid">
      <Detail label="User ID" value={user.id} />
      <Detail label="Role" value={user.role === 'admin' ? 'Admin' : 'Student'} />
      <Detail label="First Name" value={user.firstName} />
      <Detail label="Last Name" value={user.lastName} />
      <Detail label="Username" value={user.username} />
      <Detail label="Phone Number" value={user.phoneNumber} />
      <Detail label="Email" value={user.email} />
      <Detail label="Department" value={user.department?.name || user.department} />
      <Detail label="Region" value={user.region?.name || user.regionName || user.region} />
      <Detail label="Zone" value={user.zone?.name || user.zoneName || user.zone} />
      <Detail label="Woreda" value={user.woreda?.name || user.woredaName || user.woreda} />
      <Detail label="Account Status" value={user.isActive ? 'Active' : 'Inactive'} />
      <Detail label="Registration Date" value={formatDate(user.registrationDate)} />
      {user.role === 'student' && <Detail label="Registration Status" value={user.registrationStatus} />}
      {user.isProtected && <Detail label="Account Protection" value="Initial Admin — protected" />}
    </div>
    <footer className="admin-modal-actions"><button className="admin-secondary" type="button" onClick={onClose}>Close</button></footer>
  </section></div>;
}

function Detail({ label, value }) {
  return <div><span>{label}</span><strong><UserValue value={value} /></strong></div>;
}
