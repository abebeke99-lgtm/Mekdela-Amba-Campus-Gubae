import { useEffect, useState } from 'react';
import { Image, RotateCcw, Save, Upload, UserRound } from 'lucide-react';
import { api } from './services/api.js';
import PasswordField from './components/PasswordField.jsx';
import { useBranding } from './BrandingContext.jsx';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import { passwordLengthError } from './utils/passwordValidation.js';

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

function imageError(file) {
  if (!file) return '';
  if (file.size > MAX_IMAGE_SIZE) return 'Image must be 2 MB or smaller.';
  if (file.type && !ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return 'Choose a JPG, PNG, or WEBP image.';
  }
  return '';
}

function fieldErrorsFrom(error) {
  return error?.details?.fieldErrors || {};
}

function AdminFeedback({ notice, t }) {
  if (!notice) return null;
  return <p className={`admin-settings-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{t(notice.message)}</p>;
}

export function AdminProfilePage({ onUserUpdated }) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordNotice, setPasswordNotice] = useState(null);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api.adminAccountProfile(controller.signal)
      .then(({ profile: nextProfile }) => {
        if (!controller.signal.aborted) setProfile(nextProfile);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setLoadError(error?.message || 'Unable to load administrator profile.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  function selectAvatar(event) {
    const file = event.target.files?.[0] || null;
    event.currentTarget.value = '';
    const error = imageError(file);
    setAvatarError(error);
    setAvatarFile(error ? null : file);
    setAvatarPreview(!error && file ? URL.createObjectURL(file) : '');
  }

  async function saveAvatar() {
    if (!avatarFile || savingAvatar) return;
    const invalidFile = imageError(avatarFile);
    if (invalidFile) {
      setAvatarError(invalidFile);
      return;
    }
    setSavingAvatar(true);
    setAvatarError('');
    setNotice(null);
    try {
      const { profile: updated } = await api.uploadAdminAvatar(avatarFile);
      setProfile(updated);
      onUserUpdated?.(updated);
      setAvatarFile(null);
      setAvatarPreview('');
      setNotice({ type: 'success', message: 'Profile photo updated.' });
    } catch (error) {
      setAvatarError(error?.message || 'Unable to update your profile photo.');
    } finally {
      setSavingAvatar(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    if (savingPassword) return;
    const errors = {};
    if (!passwords.currentPassword) errors.currentPassword = 'Enter your current password.';
    const lengthError = passwordLengthError(passwords.newPassword);
    if (lengthError) errors.newPassword = lengthError;
    if (passwords.newPassword && passwords.newPassword === passwords.currentPassword) {
      errors.newPassword = 'New password must be different from current password.';
    }
    if (!passwords.confirmPassword) errors.confirmPassword = 'Confirm your new password.';
    else if (passwords.confirmPassword !== passwords.newPassword) {
      errors.confirmPassword = 'New password and confirmation do not match.';
    }
    if (Object.keys(errors).length) {
      setPasswordErrors(errors);
      return;
    }

    setSavingPassword(true);
    setPasswordErrors({});
    setPasswordNotice(null);
    try {
      await api.changeAdminPassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordNotice({ type: 'success', message: 'Your password was changed.' });
    } catch (error) {
      setPasswordErrors(fieldErrorsFrom(error));
      setPasswordNotice({ type: 'error', message: error?.message || 'Unable to change your password.' });
    } finally {
      setSavingPassword(false);
    }
  }

  if (loading) {
    return <div className="admin-settings-page"><p className="admin-settings-loading"><span className="admin-spinner small" />{t('Loading administrator profile...')}</p></div>;
  }
  if (loadError || !profile) {
    return <div className="admin-settings-page"><section className="admin-settings-section">
      <AdminFeedback notice={{ type: 'error', message: loadError || 'Administrator profile is unavailable.' }} t={t} />
      <button className="admin-secondary" type="button" onClick={() => setRetry((value) => value + 1)}>{t('Retry')}</button>
    </section></div>;
  }

  const avatarSrc = avatarPreview || (profile.avatarUrl ? api.assetUrl(profile.avatarUrl) : '');
  return (
    <div className="admin-settings-page admin-account-settings-page">
      <section className="admin-settings-section" aria-labelledby="admin-my-profile-title">
        <header><h2 id="admin-my-profile-title">{t('My Profile')}</h2></header>
        <AdminFeedback notice={notice} t={t} />
        <div className="admin-account-avatar-row">
          <span className="admin-account-avatar-preview">
            {avatarSrc ? <img src={avatarSrc} alt={t('Administrator profile photo')} /> : <UserRound size={32} />}
          </span>
          <label className="admin-settings-field admin-account-photo-field">
            <span>{t('Profile photo')}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectAvatar} />
            {avatarError && <small role="alert">{t(avatarError)}</small>}
          </label>
          <button className="admin-primary" type="button" onClick={saveAvatar} disabled={!avatarFile || savingAvatar}>
            <Upload size={15} />{t(savingAvatar ? 'Saving photo...' : 'Save photo')}
          </button>
        </div>
      </section>

      <section className="admin-settings-section" aria-labelledby="admin-change-password-title">
        <header><h2 id="admin-change-password-title">{t('Change password')}</h2></header>
        <AdminFeedback notice={passwordNotice} t={t} />
        <form className="admin-settings-form" onSubmit={changePassword}>
          {[
            ['currentPassword', 'Current password', 'current-password'],
            ['newPassword', 'New password', 'new-password'],
            ['confirmPassword', 'Confirm password', 'new-password'],
          ].map(([field, label, autoComplete]) => (
            <label className="admin-settings-field" key={field}>
              <span>{t(label)}</span>
              <PasswordField
                name={`admin-${field}`}
                label={label}
                className="admin-settings-password-wrap"
                toggleClassName="admin-settings-password-toggle"
                autoComplete={autoComplete}
                required
                minLength={autoComplete === 'current-password' ? undefined : 8}
                value={passwords[field]}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, [field]: event.target.value }));
                  setPasswordErrors((current) => ({ ...current, [field]: undefined }));
                  setPasswordNotice(null);
                }}
              />
              {passwordErrors[field] && <small role="alert">{t(passwordErrors[field])}</small>}
            </label>
          ))}
          <div className="admin-settings-actions">
            <button className="admin-primary" type="submit" disabled={savingPassword}>
              <Save size={15} />{t(savingPassword ? 'Updating...' : 'Change password')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function AdminLogoPage() {
  const { t } = useTranslation();
  const { logoUrl, logoSrc, setLogoUrl } = useBranding();
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function selectImage(event) {
    const file = event.target.files?.[0] || null;
    event.currentTarget.value = '';
    const invalidFile = imageError(file);
    setSelectedFile(invalidFile ? null : file);
    setPreviewUrl(!invalidFile && file ? URL.createObjectURL(file) : '');
    setError(invalidFile);
    setNotice(null);
  }

  async function saveLogo() {
    if (!selectedFile || saving) return;
    setSaving(true);
    setError('');
    setNotice(null);
    try {
      const { logoUrl: updatedLogoUrl } = await api.uploadAdminLogo(selectedFile);
      setLogoUrl(updatedLogoUrl);
      setSelectedFile(null);
      setPreviewUrl('');
      setNotice({ type: 'success', message: 'Site logo updated.' });
    } catch (requestError) {
      setError(requestError?.message || 'Unable to update the site logo.');
    } finally {
      setSaving(false);
    }
  }

  async function resetLogo() {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice(null);
    try {
      const { logoUrl: updatedLogoUrl } = await api.resetAdminLogo();
      setLogoUrl(updatedLogoUrl);
      setSelectedFile(null);
      setPreviewUrl('');
      setNotice({ type: 'success', message: 'The site logo was reset to the default.' });
    } catch (requestError) {
      setError(requestError?.message || 'Unable to reset the site logo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-settings-page admin-account-settings-page">
      <section className="admin-settings-section" aria-labelledby="admin-change-logo-title">
        <header><h2 id="admin-change-logo-title">{t('Change Logo')}</h2></header>
        <p className="admin-account-logo-help">{t('Upload a JPG, PNG, or WEBP image up to 2 MB.')}</p>
        <AdminFeedback notice={notice} t={t} />
        {error && <p className="admin-settings-error" role="alert">{t(error)}</p>}
        <div className="admin-account-logo-preview">
          <img src={previewUrl || logoSrc} alt={t('Site logo preview')} />
        </div>
        <label className="admin-settings-field admin-account-logo-field">
          <span>{t('Choose a new logo')}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectImage} />
        </label>
        <div className="admin-settings-actions admin-account-logo-actions">
          <button className="admin-secondary" type="button" onClick={resetLogo} disabled={saving || (!logoUrl && !selectedFile)}>
            <RotateCcw size={15} />{t('Reset to default')}
          </button>
          <button className="admin-primary" type="button" onClick={saveLogo} disabled={!selectedFile || saving}>
            <Image size={15} />{t(saving ? 'Saving...' : 'Save logo')}
          </button>
        </div>
      </section>
    </div>
  );
}
