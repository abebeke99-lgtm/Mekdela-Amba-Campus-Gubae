import { useEffect, useState } from 'react';
import PasswordInput from './components/PasswordField.jsx';
import { api } from './services/api.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import { useSystemStatus } from './system/SystemStatusProvider.jsx';
import { passwordLengthError } from './utils/passwordValidation.js';
import './admin-settings.css';

const EMPTY_PASSWORD = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};
const DEFAULT_STATUS = { isOpen: true, closedMessage: '' };
const adminUsernamePattern = /^[A-Za-z0-9._]+$/;

function adminUsernameError(value) {
  const username = value.trim();
  if (username.length < 3 || username.length > 30) return 'Username must be 3 to 30 characters.';
  if (!adminUsernamePattern.test(username)) {
    return 'Use only letters, numbers, dots, and underscores in the username.';
  }
  return '';
}

function PasswordField({ label, name, value, visible, onChange, onToggle, autoComplete, error }) {
  const { t } = useTranslation();
  return <label className="admin-settings-field">
    <span>{t(label)}</span>
    <PasswordInput
      name={name}
      label={label}
      autoComplete={autoComplete}
      value={value}
      minLength={autoComplete === 'current-password' ? undefined : 8}
      onChange={(event) => onChange(event.target.value)}
      required
      shown={visible}
      onToggle={onToggle}
      className="admin-settings-password-wrap"
      toggleClassName="admin-settings-password-toggle"
    />
    {error && <small role="alert">{t(error)}</small>}
  </label>;
}

export default function AdminSettings({ onUserUpdated }) {
  const { t, language, setLanguage } = useTranslation();
  const { updateStatus } = useSystemStatus();
  const [profile, setProfile] = useState(null);
  const [firstName, setFirstName] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [profileFieldError, setProfileFieldError] = useState('');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [usernamePassword, setUsernamePassword] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [usernameFieldErrors, setUsernameFieldErrors] = useState({});
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameNotice, setUsernameNotice] = useState('');
  const [passwords, setPasswords] = useState(EMPTY_PASSWORD);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordNotice, setPasswordNotice] = useState('');
  const [statusDraft, setStatusDraft] = useState(DEFAULT_STATUS);
  const [statusSaved, setStatusSaved] = useState(DEFAULT_STATUS);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [confirmStatus, setConfirmStatus] = useState(null);
  const [socialLinks, setSocialLinks] = useState({ telegram: '', youtube: '', whatsapp: '', facebook: '', linkedin: '' });
  const [socialLinksSaved, setSocialLinksSaved] = useState({ telegram: '', youtube: '', whatsapp: '', facebook: '', linkedin: '' });
  const [socialLinksLoading, setSocialLinksLoading] = useState(true);
  const [socialLinksSaving, setSocialLinksSaving] = useState(false);
  const [socialLinksError, setSocialLinksError] = useState('');
  const [socialLinksNotice, setSocialLinksNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api.adminProfile(controller.signal)
      .then(({ profile: nextProfile }) => {
        if (controller.signal.aborted) return;
        setProfile(nextProfile);
        setFirstName(nextProfile.firstName || '');
        setUsernameDraft(nextProfile.username || '');
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setProfileError(error?.message || 'Unable to load administrator profile.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setProfileLoading(false);
      });

    api.adminSystemStatus(controller.signal)
      .then(({ status: nextStatus }) => {
        if (controller.signal.aborted) return;
        const savedStatus = { isOpen: nextStatus.isOpen, closedMessage: nextStatus.closedMessage || '' };
        setStatusDraft(savedStatus);
        setStatusSaved(savedStatus);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setStatusError(error?.message || 'Unable to load system status.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setStatusLoading(false);
      });
    api.adminSocialLinks(controller.signal)
      .then((links) => {
        if (controller.signal.aborted) return;
        const next = { telegram: '', youtube: '', whatsapp: '', facebook: '', linkedin: '', ...links };
        setSocialLinks(next);
        setSocialLinksSaved(next);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setSocialLinksError(error?.message || 'Unable to load social links.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setSocialLinksLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function saveSocialLinks() {
    setSocialLinksSaving(true);
    setSocialLinksError('');
    setSocialLinksNotice('');
    try {
      await api.updateAdminSocialLinks(socialLinks);
      setSocialLinksSaved(socialLinks);
      setSocialLinksNotice('Social links updated.');
    } catch (error) {
      setSocialLinksError(error?.message || 'Unable to update social links.');
    } finally {
      setSocialLinksSaving(false);
    }
  }

  async function saveAccount(event) {
    event.preventDefault();
    if (profileSaving || !profile) return;
    setProfileSaving(true);
    setProfileError('');
    setProfileFieldError('');
    setProfileNotice('');
    try {
      const { profile: updated } = await api.updateAdminProfile({ firstName });
      setProfile(updated);
      setFirstName(updated.firstName || '');
      onUserUpdated?.(updated);
      setProfileNotice('Account information saved.');
    } catch (error) {
      const fieldError = error?.details?.fieldErrors?.firstName;
      if (fieldError) setProfileFieldError(fieldError);
      else setProfileError(error?.message || 'Unable to save account information.');
    } finally {
      setProfileSaving(false);
    }
  }

  function cancelAccount() {
    setFirstName(profile?.firstName || '');
    setProfileError('');
    setProfileFieldError('');
    setProfileNotice('');
  }

  async function changeUsername(event) {
    event.preventDefault();
    if (usernameSaving || !profile) return;
    const username = usernameDraft.trim();
    const validationError = adminUsernameError(username);
    if (validationError) {
      setUsernameFieldErrors({ username: validationError });
      return;
    }
    if (!usernameHasChanges) return;
    if (!usernamePassword) {
      setUsernameFieldErrors({ currentPassword: 'Current password is required.' });
      return;
    }
    setUsernameSaving(true);
    setUsernameError('');
    setUsernameFieldErrors({});
    setUsernameNotice('');
    try {
      const { profile: updated } = await api.changeAdminUsername({ username, currentPassword: usernamePassword });
      setProfile(updated);
      setUsernameDraft(updated.username);
      setUsernamePassword('');
      setVisiblePasswords((current) => ({ ...current, usernamePassword: false }));
      onUserUpdated?.(updated);
      setUsernameNotice('Username updated successfully.');
    } catch (error) {
      const fieldErrors = error?.details?.fieldErrors || {};
      setUsernameFieldErrors(fieldErrors);
      if (error?.status === 401 && !fieldErrors.currentPassword) {
        setUsernameError('Your administrator session has expired. Sign in again.');
      } else if (error?.status === 0 || [502, 503, 504].includes(error?.status)) {
        setUsernameError('Unable to connect to the server. Please try again.');
      } else if (!Object.keys(fieldErrors).length) {
        setUsernameError(error?.message || 'Unable to update your username.');
      }
    } finally {
      setUsernameSaving(false);
    }
  }

  function cancelUsername() {
    setUsernameDraft(profile?.username || '');
    setUsernamePassword('');
    setUsernameError('');
    setUsernameFieldErrors({});
    setUsernameNotice('');
    setVisiblePasswords((current) => ({ ...current, usernamePassword: false }));
  }

  function updatePassword(field, value) {
    setPasswords((current) => ({ ...current, [field]: value }));
    setPasswordError('');
    setPasswordNotice('');
  }

  function cancelPassword() {
    setPasswords(EMPTY_PASSWORD);
    setPasswordError('');
    setPasswordNotice('');
    setVisiblePasswords((current) => ({ ...current, currentPassword: false, newPassword: false, confirmPassword: false }));
  }

  async function changePassword(event) {
    event.preventDefault();
    if (passwordSaving) return;
    if (!passwords.currentPassword) {
      setPasswordError('Current password is required.');
      return;
    }
    const passwordError = passwordLengthError(passwords.newPassword);
    if (passwordError) {
      setPasswordError(passwordError);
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
    setPasswordNotice('');
    try {
      await api.changeAdminPassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords(EMPTY_PASSWORD);
      setVisiblePasswords((current) => ({ ...current, currentPassword: false, newPassword: false, confirmPassword: false }));
      setPasswordNotice('Password updated. Your other sessions have been signed out.');
    } catch (error) {
      setPasswordError(error?.message || 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  async function saveSystemStatus(nextStatus = statusDraft) {
    if (statusSaving) return;
    setStatusSaving(true);
    setStatusError('');
    setStatusNotice('');
    try {
      const { status: updated } = await api.updateAdminSystemStatus({
        isOpen: nextStatus.isOpen,
        closedMessage: nextStatus.closedMessage,
      });
      const saved = { isOpen: updated.isOpen, closedMessage: updated.closedMessage || '' };
      setStatusDraft(saved);
      setStatusSaved(saved);
      updateStatus(saved);
      setStatusNotice('System status updated.');
    } catch (error) {
      setStatusError(error?.message || 'Unable to update system status.');
    } finally {
      setStatusSaving(false);
      setConfirmStatus(null);
    }
  }

  function cancelSystemStatus() {
    setStatusDraft({ ...statusSaved });
    setStatusError('');
    setStatusNotice('');
  }

  function handleStatusToggle() {
    const nextIsOpen = !statusDraft.isOpen;
    setConfirmStatus(nextIsOpen);
  }

  const usernameHasChanges = Boolean(profile?.username)
    && usernameDraft.trim().toLowerCase() !== profile.username.toLowerCase();
  const usernameValidationError = usernameHasChanges ? adminUsernameError(usernameDraft) : '';
  const usernameCanSave = usernameHasChanges && !usernameValidationError;
  return <div className="admin-page-content admin-settings-page">
    <div className="admin-settings-stack">
      <section className="admin-settings-section" aria-labelledby="admin-profile-title">
        <header><h2 id="admin-profile-title">{t('Account Information')}</h2></header>
        {profileNotice && <p className="admin-settings-notice success" role="status">{t(profileNotice)}</p>}
        {profileError && <p className="admin-settings-error" role="alert">{t(profileError)}</p>}
        {profileLoading
          ? <p className="admin-settings-loading"><span className="admin-spinner small" /> {t('Loading administrator profile…')}</p>
          : profile && <form className="admin-settings-form" onSubmit={saveAccount}>
            <label className="admin-settings-field">
              <span>{t('First Name')}</span>
              <input value={firstName} onChange={(event) => { setFirstName(event.target.value); setProfileFieldError(''); setProfileNotice(''); }} maxLength={80} required />
              {profileFieldError && <small role="alert">{t(profileFieldError)}</small>}
            </label>
            <div className="admin-settings-actions">
              <button type="button" className="admin-secondary" onClick={cancelAccount} disabled={profileSaving}>{t('Cancel')}</button>
              <button type="submit" className="admin-primary" disabled={profileSaving}>{profileSaving ? t('Saving…') : t('Save Changes')}</button>
            </div>
          </form>}
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-username-title">
        <header><h2 id="admin-username-title">{t('Change Username')}</h2></header>
        {usernameNotice && <p className="admin-settings-notice success" role="status">{t(usernameNotice)}</p>}
        {usernameError && <p className="admin-settings-error" role="alert">{t(usernameError)}</p>}
        {profileLoading
          ? <p className="admin-settings-loading"><span className="admin-spinner small" /> {t('Loading administrator profile…')}</p>
          : profile && <form className="admin-settings-form" onSubmit={changeUsername}>
            <label className="admin-settings-field">
              <span>{t('Current Username')}</span>
              <input value={profile.username || ''} readOnly aria-readonly="true" />
            </label>
            <label className="admin-settings-field">
              <span>{t('New Username')}</span>
              <input
                autoComplete="username"
                value={usernameDraft}
                onChange={(event) => {
                  setUsernameDraft(event.target.value);
                  setUsernameFieldErrors((current) => ({ ...current, username: undefined }));
                  setUsernameError('');
                  setUsernameNotice('');
                }}
                aria-invalid={Boolean(usernameFieldErrors.username || usernameValidationError)}
                maxLength={30}
                required
              />
              {(usernameFieldErrors.username || usernameValidationError) && <small role="alert">{t(usernameFieldErrors.username || usernameValidationError)}</small>}
            </label>
            {usernameHasChanges && <PasswordField
              label="Current Password"
              name="username-current-password"
              autoComplete="current-password"
              value={usernamePassword}
              visible={Boolean(visiblePasswords.usernamePassword)}
              onChange={(value) => { setUsernamePassword(value); setUsernameFieldErrors((current) => ({ ...current, currentPassword: undefined })); }}
              onToggle={() => setVisiblePasswords((current) => ({ ...current, usernamePassword: !current.usernamePassword }))}
              error={usernameFieldErrors.currentPassword}
            />}
            <div className="admin-settings-actions">
              <button type="button" className="admin-secondary" onClick={cancelUsername} disabled={usernameSaving}>{t('Cancel')}</button>
              <button type="submit" className="admin-primary" disabled={usernameSaving || !usernameCanSave}>{usernameSaving ? t('Saving…') : t('Save Changes')}</button>
            </div>
          </form>}
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-password-title">
        <header><h2 id="admin-password-title">{t('Change Password')}</h2></header>
        {passwordNotice && <p className="admin-settings-notice success" role="status">{t(passwordNotice)}</p>}
        {passwordError && <p className="admin-settings-error" role="alert">{t(passwordError)}</p>}
        <form className="admin-settings-form admin-password-form" onSubmit={changePassword}>
          <PasswordField label="Current Password" name="currentPassword" autoComplete="current-password" value={passwords.currentPassword} visible={Boolean(visiblePasswords.currentPassword)} onChange={(value) => updatePassword('currentPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, currentPassword: !current.currentPassword }))} />
          <PasswordField label="New Password" name="newPassword" autoComplete="new-password" value={passwords.newPassword} visible={Boolean(visiblePasswords.newPassword)} onChange={(value) => updatePassword('newPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, newPassword: !current.newPassword }))} />
          <PasswordField label="Confirm New Password" name="confirmPassword" autoComplete="new-password" value={passwords.confirmPassword} visible={Boolean(visiblePasswords.confirmPassword)} onChange={(value) => updatePassword('confirmPassword', value)} onToggle={() => setVisiblePasswords((current) => ({ ...current, confirmPassword: !current.confirmPassword }))} />
          <div className="admin-settings-actions">
            <button type="button" className="admin-secondary" onClick={cancelPassword} disabled={passwordSaving}>{t('Cancel')}</button>
            <button type="submit" className="admin-primary" disabled={passwordSaving}>{passwordSaving ? t('Updating…') : t('Update Password')}</button>
          </div>
        </form>
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-system-status-title">
        <header><h2 id="admin-system-status-title">{t('System Status')}</h2></header>
        {statusNotice && <p className="admin-settings-notice success" role="status">{t(statusNotice)}</p>}
        {statusError && <p className="admin-settings-error" role="alert">{t(statusError)}</p>}
        {statusLoading
          ? <p className="admin-settings-loading"><span className="admin-spinner small" /> {t('Loading system status…')}</p>
          : <div className="admin-settings-form">
            <div className="admin-settings-status-control">
              <div><strong>{t(statusDraft.isOpen ? 'System is open' : 'System is closed')}</strong></div>
              <button type="button" className={`admin-settings-switch${statusDraft.isOpen ? ' on' : ''}`} role="switch" aria-checked={statusDraft.isOpen} aria-label={t('System Status')} onClick={handleStatusToggle} disabled={statusSaving || Boolean(statusError)}>
                <span />
              </button>
            </div>
            <label className="admin-settings-field">
              <span>{t('Closed Message (optional)')}</span>
              <textarea value={statusDraft.closedMessage} onChange={(event) => { setStatusDraft((current) => ({ ...current, closedMessage: event.target.value })); setStatusNotice(''); }} rows={3} maxLength={500} placeholder={t('Student services are temporarily closed.')} disabled={Boolean(statusError)} />
            </label>
            <div className="admin-settings-actions">
              <button type="button" className="admin-secondary" onClick={cancelSystemStatus} disabled={statusSaving}>{t('Cancel')}</button>
              <button type="button" className="admin-primary" onClick={() => saveSystemStatus()} disabled={statusSaving || Boolean(statusError) || (statusDraft.isOpen === statusSaved.isOpen && statusDraft.closedMessage === statusSaved.closedMessage)}>{statusSaving ? t('Saving…') : t('Save Changes')}</button>
            </div>
          </div>}
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-social-links-title">
        <header><h2 id="admin-social-links-title">{t('Social Media Links')}</h2></header>
        {socialLinksNotice && <p className="admin-settings-notice success" role="status">{t(socialLinksNotice)}</p>}
        {socialLinksError && <p className="admin-settings-error" role="alert">{t(socialLinksError)}</p>}
        {socialLinksLoading
          ? <p className="admin-settings-loading"><span className="admin-spinner small" /> {t('Loading…')}</p>
          : <div className="admin-settings-form">
            {['telegram', 'youtube', 'whatsapp', 'facebook', 'linkedin'].map((platform) => (
              <label className="admin-settings-field" key={platform}>
                <span>{t(platform.charAt(0).toUpperCase() + platform.slice(1))}</span>
                <input type="url" value={socialLinks[platform]} onChange={(event) => setSocialLinks((current) => ({ ...current, [platform]: event.target.value }))} placeholder={`https://${platform === 'linkedin' ? 'linkedin.com/company' : platform + '.com'}/...`} />
              </label>
            ))}
            <div className="admin-settings-actions">
              <button type="button" className="admin-secondary" onClick={() => setSocialLinks(socialLinksSaved)} disabled={socialLinksSaving}>{t('Cancel')}</button>
              <button type="button" className="admin-primary" onClick={saveSocialLinks} disabled={socialLinksSaving || JSON.stringify(socialLinks) === JSON.stringify(socialLinksSaved)}>{socialLinksSaving ? t('Saving…') : t('Save Changes')}</button>
            </div>
          </div>}
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-language-title">
        <header><h2 id="admin-language-title">{t('Language')}</h2></header>
        <label className="admin-settings-field admin-settings-language">
          <span>{t('Language')}</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="en">{t('English')}</option>
            <option value="am">{t('አማርኛ')}</option>
          </select>
        </label>
      </section>
    </div>

    {confirmStatus !== null && <div className="admin-settings-dialog-backdrop">
      <section className="admin-settings-dialog" role="alertdialog" aria-modal="true" aria-labelledby="system-status-dialog-title" aria-describedby="system-status-dialog-description">
        <h2 id="system-status-dialog-title">{t('System Status')}</h2>
        <p id="system-status-dialog-description">{t(confirmStatus
          ? 'Reopen the student services?'
          : 'Close the student services? Students will not be able to sign in, register, or use student services.')}</p>
        <div className="admin-settings-actions">
          <button type="button" className="admin-secondary" onClick={() => setConfirmStatus(null)} disabled={statusSaving}>{t('Cancel')}</button>
          <button type="button" className="admin-primary" onClick={() => saveSystemStatus({ ...statusDraft, isOpen: confirmStatus })} disabled={statusSaving}>{t(confirmStatus ? 'Confirm Open' : 'Confirm Close')}</button>
        </div>
      </section>
    </div>}
  </div>;
}
