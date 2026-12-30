import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n/TranslationProvider.jsx';
import { api } from '../services/api.js';
import SocialMediaLinks from './SocialMediaLinks.jsx';
import FooterCredit from './FooterCredit.jsx';
import { useBranding } from '../BrandingContext.jsx';
import LogoImage from './LogoImage.jsx';
import './footer.css';

export default function Footer({ signedIn = false }) {
  const { t } = useTranslation();
  const { logoSrc } = useBranding();
  const [socialLinks, setSocialLinks] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    api.systemStatus(controller.signal)
      .then((payload) => setSocialLinks(payload?.socialLinks || payload?.systemStatus?.socialLinks || {}))
      .catch(() => setSocialLinks({}));
    return () => controller.abort();
  }, []);

  return (
    <footer className="site-footer">
      <div className="site-footer-main">
        <div className="site-footer-brand">
          <a className="site-footer-logo" href="/" aria-label="Mekdela Amba Campus Gubae">
            <span className="site-footer-mark"><LogoImage src={logoSrc} /></span>
            <span className="site-footer-brand-copy">
              <strong>Mekdela Amba Campus Gubae</strong>
              <small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small>
              <small>{t('Student Registration System')}</small>
            </span>
          </a>
          <p>{t('Access the existing student registration and administration services.')}</p>
        </div>
        <nav className="site-footer-column" aria-label={t('Quick Links')}>
          <h2>{t('Quick Links')}</h2>
          <a href="/">{t('Home')}</a>
          <a href="/about">{t('About Us')}</a>
          <a href="/contact">{t('Contact Us')}</a>
        </nav>
        <div className="site-footer-column">
          <h2>{t('Student Services')}</h2>
          {!signedIn && (
            <>
              <a href="/register">{t('Student Registration')}</a>
              <a href="/login">{t('Sign In')}</a>
            </>
          )}
        </div>
        <div className="site-footer-column">
          <h2>{t('Contact')}</h2>
          <p>{t('Email')}: <a href="mailto:bekelea906@gmail.com">bekelea906@gmail.com</a></p>
          <p>{t('Phone')}: <a href="tel:+251986481821">0986481821</a></p>
        </div>
      </div>
      {Object.values(socialLinks).some(Boolean) && (
        <div className="site-footer-social">
          <h2>{t('Social Media')}</h2>
          <SocialMediaLinks links={socialLinks} />
        </div>
      )}
      <div className="site-footer-bottom">
        <span>{t('2019 E.C.')}</span>
        <FooterCredit />
      </div>
    </footer>
  );
}