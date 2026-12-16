import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api } from './services/api.js';
import './admin-settings.css';

const EMPTY_PASSWORD = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

function AccountInfoCard({ icon: Icon, label, value }) {
  return <article className="admin-settings-info-card"><span><Icon size={20} /></span><div><small>{label}</small><strong>{value}</strong></div></article>;
}

function PasswordField({ label, name, value, visible, onChange, onToggle, autoComplete }) {
  return <label className="admin-settings-field">
    <span>{label}</span>
    <span className="admin-settings-password-wrap">
      <input
        type={visible ? 'text' : 'password'}
        name={name}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        minLength={4}
        required
      />
      <button type="button" className="admin-settings-password-toggle" aria-label={`${visible ? 'Hide' : 'Show'} ${label}`} onClick={onToggle}>
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  </label>;
}

export default function AdminSettings({ user, authenticated, onUserUpdated }) {
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [profileErrors, setProfileErrors] = useState({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState(null);
  const [profileRetry, setProfileRetry] = useState(0);
  const [passwords, setPasswords] = useState(EMPTY_PASSWORD);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState(null);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setProfileLoading(true);
    setProfileError('');
    api.adminProfile(controller.signal)
      .then(({ profile: nextProfile }) => {
        if (!controller.signal.aborted) setProfile(nextProfile);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setProfileError(error?.message || 'Unable to load administrator profile.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setProfileLoading(false);
      });
    return () => controller.abort();
  }, [profileRetry]);

  function updateProfile(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
    setProfileErrors((current) => ({ ...current, [field]: undefined }));
    setProfileNotice(null);
  }

  function cancelProfileChanges() {
    setProfileErrors({});
    setProfileError('');
    setProfileNotice(null);
    setProfileRetry((value) => value + 1);
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (profileSaving || !profile) return;
    setProfileSaving(true);
    setProfileError('');
    setProfileErrors({});
    setProfileNotice(null);
    try {
      const { profile: updated } = await api.updateAdminProfile({
        firstName: profile.firstName,
        lastName: profile.lastName,
        username: profile.username,
      });
      setProfile(updated);
      onUserUpdated(updated);
      setProfileNotice({ type: 'success', text: 'Profile information saved.' });
    } catch (error) {
      setProfileError(error?.message || 'Unable to save profile information.');
      setProfileErrors(error?.details?.fieldErrors || {});
    } finally {
      setProfileSaving(false);
    }
  }

  function updatePassword(field, value) {
    setPasswords((current) => ({ ...current, [field]: value }));
    setPasswordError('');
    setPasswordNotice(null);
  }

  function cancelPasswordChange() {
    setPasswords(EMPTY_PASSWORD);
    setPasswordError('');
    setPasswordNotice(null);
    setVisiblePasswords({});
  }

  async function changePassword(event) {
    event.preventDefault();
    if (passwordSaving) return;
    if (passwords.newPassword.length < 4 || passwords.newPassword.length > 8) {
      setPasswordError('New password must be 4 to 8 characters.');
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setPasswordSaving(true);
    setPasswordError('');
    setPasswordNotice(null);
    try {
      const result = await api.changeAdminPassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords(EMPTY_PASSWORD);
      setVisiblePasswords({});
      setPasswordNotice({ type: 'success', text: result.message || 'Password updated successfully.' });
    } catch (error) {
      setPasswordError(error?.message || 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  return <div className="admin-page-content admin-settings-page">
    <section className="admin-page-intro">
      <div><p>WORKSPACE | SETTINGS</p><h1>Settings</h1><span>Session and registry connection details.</span></div>
      <span className="admin-page-intro-icon"><ShieldCheck size={22} /></span>
    </section>

    <section className="admin-settings-info-grid" aria-label="Read-only system information">
      <AccountInfoCard icon={GraduationCap} label="Institution" value={<>Mekdela Amba Campus Gubae<br /><span lang="am">መቅደላ አምባ ግቢ ጉባኤ</span></>} />
      <AccountInfoCard icon={UserRound} label="Account Role" value={user?.role === 'admin' ? 'Administrator access' : user?.role || 'Role unavailable'} />
      <AccountInfoCard icon={ShieldCheck} label="Session Security" value={authenticated ? 'Authenticated using the backend session' : 'Session not authenticated'} />
    </section>

    <section className="admin-settings-section" aria-labelledby="admin-profile-title">
      <header><div><p>ADMINISTRATOR ACCOUNT</p><h2 id="admin-profile-title">Profile Information</h2><span>Update your administrator profile details.</span></div></header>
      {profileNotice && <p className={`admin-settings-notice ${profileNotice.type}`} role="status">{profileNotice.text}</p>}
      {profileError && <div className="admin-settings-error" role="alert"><span>{profileError}</span><button type="button" className="admin-secondary" onClick={() => setProfileRetry((value) => value + 1)}>Retry</button></div>}
      {profileLoading
        ? <p className="admin-settings-loading"><span className="admin-spinner small" /> Loading administrator profile…</p>
        : profile && <form className="admin-settings-form" onSubmit={saveProfile}>
          <label className="admin-settings-field">
            <span>First Name</span>
            <input value={profile.firstName || ''} onChange={(event) => updateProfile('firstName', event.target.value)} maxLength={80} required />
            {profileErrors.firstName && <small role="alert">{profileErrors.firstName}</small>}
          </label>
          <label className="admin-settings-field">
            <span>Last Name</span>
            <input value={profile.lastName || ''} onChange={(event) => updateProfile('lastName', event.target.value)} maxLength={80} required />
            {profileErrors.lastName && <small role="alert">{profileErrors.lastName}</small>}
          </label>
          <label className="admin-settings-field">
            <span>Username</span>
            <input autoComplete="username" value={profile.username || ''} onChange={(event) => updateProfile('username', event.target.value)} maxLength={80} required />
            {profileErrors.username && <small role="alert">{profileErrors.username}</small>}
          </label>
          <p className="admin-settings-supported-fields">Email and phone number are not stored for administrator accounts.</p>
          <div className="admin-settings-actions">
            <button type="button" className="admin-secondary" onClick={cancelProfileChanges} disabled={profileSaving}>Cancel</button>
            <button type="submit" className="admin-primary" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save Changes'}</button>
          </div>
        </form>}
    </section>

    <section className="admin-settings-section" aria-labelledby="admin-password-title">
      <header><div><p>ADMINISTRATOR ACCOUNT</p><h2 id="admin-password-title">Change Password</h2><span>Verify your current password before choosing a new one.</span></div></header>
      {passwordNotice && <p className={`admin-settings-notice ${passwordNotice.type}`} role="status">{passwordNotice.text}</p>}
      {passwordError && <p className="admin-settings-error" role="alert">{passwordError}</p>}
      <form className="admin-settings-form admin-password-form" onSubmit={changePassword}>
        <PasswordField label="Current Password" name="currentPassword" autoComplete="current-password" value={passwords.currentPassword} visible={Boolean(visiblePasswords.currentPassword)} onChange={(value) => updatePassword('currentPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, currentPassword: !current.currentPassword }))} />
        <PasswordField label="New Password" name="newPassword" autoComplete="new-password" value={passwords.newPassword} visible={Boolean(visiblePasswords.newPassword)} onChange={(value) => updatePassword('newPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, newPassword: !current.newPassword }))} />
        <PasswordField label="Confirm New Password" name="confirmPassword" autoComplete="new-password" value={passwords.confirmPassword} visible={Boolean(visiblePasswords.confirmPassword)} onChange={(value) => updatePassword('confirmPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, confirmPassword: !current.confirmPassword }))} />
        <small className="admin-settings-password-hint">Password must be 4 to 8 characters. Other administrator sessions will be signed out.</small>
        <div className="admin-settings-actions">
          <button type="button" className="admin-secondary" onClick={cancelPasswordChange} disabled={passwordSaving}>Cancel</button>
          <button type="submit" className="admin-primary" disabled={passwordSaving}>{passwordSaving ? 'Updating…' : 'Update Password'}</button>
        </div>
      </form>
    </section>
  </div>;
}
