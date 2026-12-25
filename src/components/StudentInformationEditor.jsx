import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../services/api.js';
import { useTranslation } from '../i18n/TranslationProvider.jsx';
import { birthYearRange } from '../../shared/ethiopianCalendar.js';

const namePattern = /^[\p{L}\p{M} ]+$/u;

function studentForm(student) {
  return {
    firstName: student.firstName || '',
    middleName: student.middleName || '',
    lastName: student.lastName || '',
    spiritualName: student.spiritualName || '',
    birthYear: student.birthYear ?? '',
    email: student.email || '',
    mobileNumber: student.mobileNumber ?? student.phoneNumber ?? '',
    gender: student.gender || '',
    departmentId: student.departmentId || student.department?.id || '',
    region: student.regionName || student.region?.name || '',
    zone: student.zoneName || student.zone?.name || '',
    woreda: student.woredaName || student.woreda?.name || '',
  };
}

function validateForm(values) {
  const errors = {};
  const firstName = values.firstName.trim();
  const middleName = values.middleName.trim();
  const lastName = values.lastName.trim();
  const spiritualName = values.spiritualName.trim();
  const birthYear = values.birthYear === '' ? null : Number(values.birthYear);
  const email = values.email.trim();
  const mobileNumber = values.mobileNumber.trim();

  if (!firstName) errors.firstName = 'First name is required.';
  else if (!namePattern.test(firstName)) errors.firstName = 'Enter a valid first name.';
  if (middleName && !namePattern.test(middleName)) errors.middleName = 'Enter a valid middle name.';
  if (!lastName) errors.lastName = 'Last name is required.';
  else if (!namePattern.test(lastName)) errors.lastName = 'Enter a valid last name.';
  if (spiritualName && (Array.from(spiritualName).length < 2 || Array.from(spiritualName).length > 100 || !/^[\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]+$/u.test(spiritualName))) {
    errors.spiritualName = 'Spiritual name must use Amharic (Ethiopic) or English letters.';
  }
  if (birthYear != null) {
    const range = birthYearRange();
    if (!Number.isInteger(birthYear) || String(values.birthYear).length !== 4 || birthYear < range.minimum || birthYear > range.maximum) {
      errors.birthYear = 'Birth Year (E.C.) must be a valid 4-digit year.';
    }
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
  if (!/^0[79]\d{8}$/.test(mobileNumber)) errors.mobileNumber = mobileNumber
    ? 'Enter 10 digits starting with 09 or 07.'
    : 'Mobile number is required.';
  if (!values.departmentId) errors.departmentId = 'Department is required.';
  if (values.region.length > 100) errors.region = 'Location must be 100 characters or fewer.';
  if (values.zone.length > 100) errors.zone = 'Location must be 100 characters or fewer.';
  if (values.woreda.length > 100) errors.woreda = 'Location must be 100 characters or fewer.';
  return errors;
}

function serverFieldErrors(error) {
  const errors = error?.details?.fieldErrors;
  return errors && typeof errors === 'object' ? errors : {};
}

export default function StudentInformationEditor({
  student,
  focusField,
  saving,
  onCancel,
  onSave,
}) {
  const { t } = useTranslation();
  const originalValues = useMemo(() => studentForm(student), [student]);
  const [values, setValues] = useState(originalValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [departments, setDepartments] = useState([]);
  const [loadingDepartments, setLoadingDepartments] = useState(true);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentRetry, setDepartmentRetry] = useState(0);
  const fieldRefs = useRef({});
  const hasChanges = Object.keys(originalValues).some((key) => originalValues[key] !== values[key]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingDepartments(true);
    setDepartmentError('');
    api.publicDepartments(controller.signal)
      .then(setDepartments)
      .catch((error) => {
        if (error.name !== 'AbortError') setDepartmentError(error.message || 'Unable to load departments. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDepartments(false);
      });
    return () => controller.abort();
  }, [departmentRetry]);

  useEffect(() => {
    if (!focusField || (focusField === 'departmentId' && loadingDepartments)) return undefined;
    const timeout = window.setTimeout(() => fieldRefs.current[focusField]?.focus(), 0);
    return () => window.clearTimeout(timeout);
  }, [focusField, loadingDepartments]);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape' && !saving) onCancel();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onCancel, saving]);

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    setSubmitError('');
  }

  async function submit(event) {
    event.preventDefault();
    const nextErrors = validateForm(values);
    setErrors(nextErrors);
    setSubmitError('');
    if (Object.keys(nextErrors).length) return;

    try {
      await onSave({
        firstName: values.firstName.trim(),
        middleName: values.middleName.trim() || null,
        lastName: values.lastName.trim(),
        spiritualName: values.spiritualName.trim() || null,
        birthYear: values.birthYear === '' ? null : Number(values.birthYear),
        email: values.email.trim() || null,
        mobileNumber: values.mobileNumber.trim(),
        gender: values.gender || null,
        departmentId: values.departmentId,
        region: values.region.trim() || null,
        zone: values.zone.trim() || null,
        woreda: values.woreda.trim() || null,
      });
    } catch (error) {
      const fieldErrors = serverFieldErrors(error);
      setErrors((current) => ({ ...current, ...fieldErrors }));
      if (!Object.keys(fieldErrors).length) setSubmitError(error.message || 'Unable to update your information.');
    }
  }

  function refFor(field) {
    return (element) => { fieldRefs.current[field] = element; };
  }

  function renderError(field) {
    return errors[field] ? <small className="student-editor-field-error" role="alert">{t(errors[field])}</small> : null;
  }

  const currentDepartment = student.departmentId && student.department?.name
    && !departments.some((department) => department.id === student.departmentId)
    ? [{ id: student.departmentId, name: student.department.name }]
    : [];
  const departmentOptions = [...currentDepartment, ...departments];

  return (
    <div
      className="student-information-editor-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onCancel();
      }}
    >
      <section className="student-information-editor" role="dialog" aria-modal="true" aria-labelledby="student-information-editor-title">
        <header className="student-information-editor-header">
          <div>
            <small>{t('My Information')}</small>
            <h2 id="student-information-editor-title">{t('Edit student information')}</h2>
          </div>
          <button type="button" aria-label={t('Close dialog')} onClick={onCancel} disabled={saving}><X size={19} /></button>
        </header>

        {departmentError && (
          <div className="student-editor-department-error" role="alert">
            <span>{t(departmentError)}</span>
            <button type="button" onClick={() => setDepartmentRetry((attempt) => attempt + 1)}>{t('Retry')}</button>
          </div>
        )}
        {submitError && <p className="student-editor-submit-error" role="alert">{t(submitError)}</p>}

        <form className="student-information-editor-form" onSubmit={submit} noValidate>
          <label>
            <span>{t('First Name')}<b aria-hidden="true">*</b></span>
            <input ref={refFor('firstName')} name="firstName" value={values.firstName} onChange={updateField} maxLength={80} aria-invalid={Boolean(errors.firstName)} />
            {renderError('firstName')}
          </label>
          <label>
            <span>{t('Middle Name')}</span>
            <input ref={refFor('middleName')} name="middleName" value={values.middleName} onChange={updateField} maxLength={80} aria-invalid={Boolean(errors.middleName)} />
            {renderError('middleName')}
          </label>
          <label>
            <span>{t('Last Name')}<b aria-hidden="true">*</b></span>
            <input ref={refFor('lastName')} name="lastName" value={values.lastName} onChange={updateField} maxLength={80} aria-invalid={Boolean(errors.lastName)} />
            {renderError('lastName')}
          </label>
          <div className="student-editor-new-fields">
            <label>
              <span>{t('Spiritual Name')}</span>
              <input ref={refFor('spiritualName')} name="spiritualName" value={values.spiritualName} onChange={(event) => updateField({ target: { name: 'spiritualName', value: event.target.value.replace(/[^\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]/gu, '') } })} maxLength={100} aria-invalid={Boolean(errors.spiritualName)} />
              {renderError('spiritualName')}
            </label>
            <label>
              <span>{t('Birth Year (E.C.)')}</span>
              <input ref={refFor('birthYear')} name="birthYear" type="number" inputMode="numeric" value={values.birthYear} onChange={(event) => updateField({ target: { name: 'birthYear', value: event.target.value.replace(/[^0-9]/g, '').slice(0, 4) } })} min={birthYearRange().minimum} max={birthYearRange().maximum} step="1" aria-invalid={Boolean(errors.birthYear)} />
              {renderError('birthYear')}
            </label>
          </div>
          <label>
            <span>{t('Email')}</span>
            <input ref={refFor('email')} type="email" name="email" value={values.email} onChange={updateField} maxLength={254} aria-invalid={Boolean(errors.email)} />
            {renderError('email')}
          </label>
          <label>
            <span>{t('Mobile Number')}<b aria-hidden="true">*</b></span>
            <input ref={refFor('mobileNumber')} type="tel" name="mobileNumber" value={values.mobileNumber} onChange={updateField} maxLength={10} aria-invalid={Boolean(errors.mobileNumber)} />
            {renderError('mobileNumber')}
          </label>
          <fieldset className="student-editor-gender">
            <legend>{t('Gender')}</legend>
            {[
              ['M', 'Male'],
              ['F', 'Female'],
            ].map(([value, label]) => (
              <label key={value}>
                <input ref={value === 'M' ? refFor('gender') : undefined} type="radio" name="gender" value={value} checked={values.gender === value} onChange={updateField} />
                <span>{t(label)}</span>
              </label>
            ))}
            {renderError('gender')}
          </fieldset>
          <label>
            <span>{t('Department')}<b aria-hidden="true">*</b></span>
            <select ref={refFor('departmentId')} name="departmentId" value={values.departmentId} onChange={updateField} disabled={loadingDepartments} aria-invalid={Boolean(errors.departmentId)}>
              <option value="">{t(loadingDepartments ? 'Loading departments…' : 'Select an option')}</option>
              {departmentOptions.map((department) => <option key={department.id} value={department.id}>{t(department.name)}</option>)}
            </select>
            {loadingDepartments && <small className="student-editor-loading" role="status">{t('Loading departments…')}</small>}
            {renderError('departmentId')}
          </label>
          <label>
            <span>{t('Region')}</span>
            <input ref={refFor('region')} name="region" value={values.region} onChange={updateField} maxLength={100} aria-invalid={Boolean(errors.region)} />
            {renderError('region')}
          </label>
          <label>
            <span>{t('Zone')}</span>
            <input ref={refFor('zone')} name="zone" value={values.zone} onChange={updateField} maxLength={100} aria-invalid={Boolean(errors.zone)} />
            {renderError('zone')}
          </label>
          <label>
            <span>{t('Woreda')}</span>
            <input ref={refFor('woreda')} name="woreda" value={values.woreda} onChange={updateField} maxLength={100} aria-invalid={Boolean(errors.woreda)} />
            {renderError('woreda')}
          </label>

          <footer className="student-information-editor-actions">
            <button type="button" className="student-information-editor-secondary" onClick={onCancel} disabled={saving}>{t('Cancel')}</button>
            <button type="submit" className="student-information-editor-primary" disabled={!hasChanges || saving}>
              {saving ? t('Saving…') : t('Save Changes')}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
