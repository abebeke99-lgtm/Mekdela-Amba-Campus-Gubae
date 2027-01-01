import { UserRoundPen, X } from 'lucide-react';
import { useTranslation } from '../i18n/TranslationProvider.jsx';
import { api } from '../services/api.js';
import '../student-information.css';

function fullName(student) {
  return [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ').trim();
}

function fieldValue(student, key) {
  const value = student?.[key];
  if (value && typeof value === 'object') return value.name || student?.[`${key}Name`] || null;
  return student?.[`${key}Name`] || value || null;
}

function formatDate(value, locale) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(locale);
}

function InformationField({ label, value, field, onAddMissing }) {
  const { t } = useTranslation();
  const missing = value == null || value === '';
  return (
    <div className="student-information-field">
      <span>{t(label)}</span>
      <div className="student-information-value">
        <strong>{missing ? t('Not provided') : value}</strong>
        {missing && field && onAddMissing && (
          <button className="student-information-add" type="button" onClick={() => onAddMissing(field)}>{t('Add')}</button>
        )}
      </div>
    </div>
  );
}

function InformationSection({ title, children }) {
  const { t } = useTranslation();
  return (
    <section className="student-information-section">
      <h3>{t(title)}</h3>
      <div className="student-information-grid">{children}</div>
    </section>
  );
}

export default function StudentInformationView({
  student = {},
  onEdit,
  onClose,
  onAddMissing,
  hideAccountIdentifiers = false,
}) {
  const { t, language } = useTranslation();
  const name = fullName(student);
  const locale = language === 'am' ? 'am-ET' : 'en-US';
  const status = student.isActive === true
    ? t('Active')
    : student.isActive === false
      ? t('Inactive')
      : student.registrationStatus
        ? t(student.registrationStatus)
        : t('Not provided');
  const gender = student.gender === 'M'
    ? t('Male')
    : student.gender === 'F'
      ? t('Female')
      : null;

  return (
    <section className="student-information-view" aria-label={t('Student Information')}>
      <header className="student-information-header">
        {student.avatarUrl && <img className="student-information-avatar" src={api.assetUrl(student.avatarUrl)} alt={t('Profile image for {name}', { name: name || t('Student') })} />}
        <div>
          <small>{t('Student Information')}</small>
          <h2>{name || t('Not provided')}</h2>
        </div>
        <span className={`student-information-status ${student.isActive === false ? 'inactive' : ''}`}>{status}</span>
      </header>

      <InformationSection title="Personal Information">
        <InformationField label="First Name" field="firstName" value={student.firstName} onAddMissing={onAddMissing} />
        <InformationField label="Middle Name" field="middleName" value={student.middleName} onAddMissing={onAddMissing} />
        <InformationField label="Last Name" field="lastName" value={student.lastName} onAddMissing={onAddMissing} />
        <InformationField label="Spiritual Name" field="spiritualName" value={student.spiritualName} onAddMissing={onAddMissing} />
        <InformationField label="Birth Year (E.C.)" field="birthYear" value={student.birthYear} onAddMissing={onAddMissing} />
        <InformationField label="Gender" field="gender" value={gender} onAddMissing={onAddMissing} />
        <InformationField label="Email" field="email" value={student.email} onAddMissing={onAddMissing} />
        <InformationField label="Mobile Number" field="mobileNumber" value={student.mobileNumber ?? student.phoneNumber} onAddMissing={onAddMissing} />
      </InformationSection>

      <InformationSection title="Academic Information">
        <InformationField label="Department" field="departmentId" value={fieldValue(student, 'department')} onAddMissing={onAddMissing} />
        <InformationField label="Year (E.C.)" value={student.registrationYear ?? '—'} />
        <InformationField label="Year Level" value={student.yearLevel ? t(student.yearLevel) : null} />
        <InformationField label="Batch / Section" value={student.batchSection} />
      </InformationSection>

      <InformationSection title="Address Information">
        <InformationField label="Region" field="region" value={fieldValue(student, 'region')} onAddMissing={onAddMissing} />
        <InformationField label="Zone" field="zone" value={fieldValue(student, 'zone')} onAddMissing={onAddMissing} />
        <InformationField label="Woreda" field="woreda" value={fieldValue(student, 'woreda')} onAddMissing={onAddMissing} />
      </InformationSection>

      <InformationSection title="Account Information">
        {!hideAccountIdentifiers && (
          <>
            <InformationField label="Student ID" value={student.studentId || student.id} />
            <InformationField label="Student Account" value={student.username} />
            <InformationField label="Account Role" value={student.role} />
          </>
        )}
        <InformationField
          label="Account Status"
          value={student.isActive === true ? t('Active') : student.isActive === false ? t('Inactive') : null}
        />
        <InformationField label="Registration Status" value={student.registrationStatus ? t(student.registrationStatus) : null} />
        <InformationField label="Registration Date" value={formatDate(student.registrationDate || student.createdAt, locale)} />
        <InformationField label="Last Updated" value={formatDate(student.updatedAt, locale)} />
      </InformationSection>

      {(onEdit || onClose) && (
        <footer className="student-information-actions">
          {onEdit && <button className="student-information-primary" type="button" onClick={onEdit}><UserRoundPen size={16} />{t('Edit')}</button>}
          {onClose && <button className="student-information-secondary" type="button" onClick={onClose}><X size={16} />{t('Close')}</button>}
        </footer>
      )}
    </section>
  );
}
