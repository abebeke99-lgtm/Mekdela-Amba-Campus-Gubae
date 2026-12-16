import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { api } from './services/api.js';
import './admin-settings.css';

const EMPTY_PASSWORD = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

function PasswordField({
  label,
  name,
  value,
  visible,
  onChange,
  onToggle,
  autoComplete,
  required = true,
  error,
  wide = false,
}) {
  return <label className={`admin-settings-field${wide ? ' wide' : ''}`}>
    <span>{label}</span>
    <span className="admin-settings-password-wrap">
      <input
        type={visible ? 'text' : 'password'}
        name={name}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        minLength={4}
        maxLength={8}
        required={required}
      />
      <button
        type="button"
        className="admin-settings-password-toggle"
        aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
        onClick={onToggle}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
    {error && <small role="alert">{error}</small>}
  </label>;
}

export default function AdminSettings({ onUserUpdated }) {
  const [profile, setProfile] = useState(null);
  const [profileDraft, setProfileDraft] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [profileSaveError, setProfileSaveError] = useState('');
  const [profileErrors, setProfileErrors] = useState({});
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState(null);
  const [profileRetry, setProfileRetry] = useState(0);
  const [passwords, setPasswords] = useState(EMPTY_PASSWORD);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState(null);
  const [passwordError, setPasswordError] = useState('');
  const usernameChanged = Boolean(
    profile && profileDraft && profileDraft.username.trim() !== profile.username,
  );

  useEffect(() => {
    const controller = new AbortController();
    setProfileLoading(true);
    setProfileError('');
    api.adminProfile(controller.signal)
      .then(({ profile: nextProfile }) => {
        if (!controller.signal.aborted) {
          setProfile(nextProfile);
          setProfileDraft(nextProfile);
        }
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') {
          setProfileError(error?.message || 'Unable to load administrator profile.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setProfileLoading(false);
      });
    return () => controller.abort();
  }, [profileRetry]);

  function updateProfile(field, value) {
    setProfileDraft((current) => ({ ...current, [field]: value }));
    setProfileErrors((current) => ({ ...current, [field]: undefined }));
    setProfileSaveError('');
    setProfileNotice(null);
    if (field === 'username' && value.trim() === profile?.username) {
      setProfileCurrentPassword('');
      setProfileErrors((current) => ({ ...current, currentPassword: undefined }));
    }
  }

  function cancelProfileChanges() {
    if (!profile) return;
    setProfileDraft({ ...profile });
    setProfileCurrentPassword('');
    setProfileErrors({});
    setProfileSaveError('');
    setProfileNotice(null);
    setVisiblePasswords((current) => ({ ...current, profileCurrentPassword: false }));
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (profileSaving || !profile || !profileDraft) return;
    setProfileSaving(true);
    setProfileSaveError('');
    setProfileErrors({});
    setProfileNotice(null);
    try {
      const values = {
        firstName: profileDraft.firstName,
        username: profileDraft.username,
      };
      if (usernameChanged) values.currentPassword = profileCurrentPassword;
      const { profile: updated } = await api.updateAdminProfile(values);
      setProfile(updated);
      setProfileDraft(updated);
      setProfileCurrentPassword('');
      setVisiblePasswords((current) => ({ ...current, profileCurrentPassword: false }));
      onUserUpdated?.(updated);
      setProfileNotice({ type: 'success', text: 'Account information saved.' });
    } catch (error) {
      const fieldErrors = error?.details?.fieldErrors || {};
      setProfileErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) {
        setProfileSaveError(error?.message || 'Unable to save account information.');
      }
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
    setVisiblePasswords((current) => ({ ...current, currentPassword: false, newPassword: false, confirmPassword: false }));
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
    if (passwords.newPassword === passwords.currentPassword) {
      setPasswordError('New password must be different from the current password.');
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
      setVisiblePasswords((current) => ({ ...current, currentPassword: false, newPassword: false, confirmPassword: false }));
      setPasswordNotice({ type: 'success', text: result.message || 'Password updated successfully.' });
    } catch (error) {
      setPasswordError(error?.message || 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  return <div className="admin-page-content admin-settings-page">
    <section className="admin-page-intro">
      <div><p>WORKSPACE | SETTINGS</p><h1>Settings</h1><span>Manage your administrator account.</span></div>
      <span className="admin-page-intro-icon"><ShieldCheck size={22} /></span>
    </section>

    <section className="admin-settings-section" aria-labelledby="admin-profile-title">
      <header><div><p>ADMINISTRATOR ACCOUNT</p><h2 id="admin-profile-title">Account Information</h2><span>Update your administrator account details.</span></div></header>
      {profileNotice && <p className={`admin-settings-notice ${profileNotice.type}`} role="status">{profileNotice.text}</p>}
      {profileError && <div className="admin-settings-error" role="alert"><span>{profileError}</span><button type="button" className="admin-secondary" onClick={() => setProfileRetry((value) => value + 1)}>Retry</button></div>}
      {profileSaveError && <p className="admin-settings-error" role="alert">{profileSaveError}</p>}
      {profileLoading
        ? <p className="admin-settings-loading"><span className="admin-spinner small" /> Loading administrator profile…</p>
        : profileDraft && <form className="admin-settings-form" onSubmit={saveProfile}>
          <label className="admin-settings-field">
            <span>First Name</span>
            <input value={profileDraft.firstName || ''} onChange={(event) => updateProfile('firstName', event.target.value)} maxLength={80} required />
            {profileErrors.firstName && <small role="alert">{profileErrors.firstName}</small>}
          </label>
          <label className="admin-settings-field">
            <span>Username</span>
            <input autoComplete="username" value={profileDraft.username || ''} onChange={(event) => updateProfile('username', event.target.value)} maxLength={80} required />
            {profileErrors.username && <small role="alert">{profileErrors.username}</small>}
          </label>
          {usernameChanged && <PasswordField
            label="Current Password"
            name="profileCurrentPassword"
            autoComplete="current-password"
            value={profileCurrentPassword}
            visible={Boolean(visiblePasswords.profileCurrentPassword)}
            onChange={(value) => {
              setProfileCurrentPassword(value);
              setProfileErrors((current) => ({ ...current, currentPassword: undefined }));
              setProfileSaveError('');
            }}
            onToggle={() => setVisiblePasswords((current) => ({ ...current, profileCurrentPassword: !current.profileCurrentPassword }))}
            error={profileErrors.currentPassword}
            required
            wide
          />}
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
