import { useTranslation } from '../i18n/TranslationProvider.jsx';
import './footer-credit.css';

export default function FooterCredit() {
  const { t } = useTranslation();
  return (
    <div className="footer-credit">
      {t('Developed by Bekele.A')}
    </div>
  );
}
