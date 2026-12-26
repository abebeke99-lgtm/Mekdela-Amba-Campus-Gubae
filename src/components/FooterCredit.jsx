import { useTranslation } from '../i18n/TranslationProvider.jsx';
import './footer-credit.css';

export default function FooterCredit({ className = '' }) {
  const { t } = useTranslation();
  return (
    <div className={`footer-credit${className ? ` ${className}` : ''}`}>
      {t('Developed by Bekele.A')}
    </div>
  );
}
