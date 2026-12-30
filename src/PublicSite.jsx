import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  GraduationCap,
  Leaf,
  LockKeyhole,
  Mail,
  Menu,
  Monitor,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { api } from './services/api.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';
import PreferenceControls from './components/PreferenceControls.jsx';
import SocialMediaLinks from './components/SocialMediaLinks.jsx';
import LogoImage from './components/LogoImage.jsx';
import Footer from './components/Footer.jsx';
import { useBranding } from './BrandingContext.jsx';
import './public-site.css';

const DEPARTMENT_ICONS = [Leaf, Code2, BookOpen, Monitor, GraduationCap, Sparkles];
const FEATURES = [
  { title: 'Easy Student Registration', description: 'A clear, guided workflow for creating and reviewing student records.', icon: CheckCircle2 },
  { title: 'Secure Authentication', description: 'One shared sign-in backed by existing database sessions and account roles.', icon: LockKeyhole },
  { title: 'Student Information Management', description: 'Student records are managed through the existing university portal.', icon: UsersRound },
  { title: 'Department Selection', description: 'Department options come from the university reference data in the database.', icon: BookOpen },
  { title: 'Student Dashboard', description: 'Students can review their registration status and account details.', icon: Monitor },
  { title: 'Administrative Management', description: 'Authorized administrators can manage student registrations and records.', icon: ShieldCheck },
];
const HOME_CAROUSEL_IMAGES = [
  { src: '/images/home/psalms-cover.webp', width: 359, height: 557, alt: 'The Psalms of David book cover in Amharic and English.' },
  { src: '/images/home/psalms-book.webp', width: 388, height: 515, alt: 'Religious books, including a red Psalms volume.' },
  { src: '/images/home/trinity.webp', width: 335, height: 597, alt: 'An Ethiopian Orthodox icon of the Holy Trinity.' },
  { src: '/images/home/gabriel.webp', width: 414, height: 740, alt: 'Saint Gabriel depicted in an Ethiopian Orthodox icon.' },
  { src: '/images/home/medhanealem.webp', width: 415, height: 739, alt: 'An icon of Jesus Christ, venerated as Medhanealem.' },
  { src: '/images/home/mariam.webp', width: 240, height: 240, alt: 'The Virgin Mary holding the Child Jesus.' },
];

function HomeImageCarousel() {
  const { t } = useTranslation();
  const carouselRef = useRef(null);
  const activeIndexRef = useRef(0);
  const scrollEndTimeoutRef = useRef(null);
  const programmaticScrollTimeoutRef = useRef(null);
  const programmaticScrollRef = useRef(false);
  const moveBy = useCallback((direction) => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    const slides = [...carousel.querySelectorAll('.home-carousel-slide')];
    if (!slides.length) return;

    const currentIndex = activeIndexRef.current;
    const nextIndex = (currentIndex + direction + slides.length) % slides.length;
    const target = slides[nextIndex];
    const isWrapping = (direction > 0 && nextIndex === 0)
      || (direction < 0 && nextIndex === slides.length - 1);
    activeIndexRef.current = nextIndex;
    programmaticScrollRef.current = true;
    window.clearTimeout(programmaticScrollTimeoutRef.current);
    programmaticScrollTimeoutRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 1000);

    if (isWrapping) {
      carousel.scrollLeft = target.offsetLeft;
    } else {
      carousel.scrollTo({ left: target.offsetLeft, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => moveBy(1), 5000);
    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(scrollEndTimeoutRef.current);
      window.clearTimeout(programmaticScrollTimeoutRef.current);
    };
  }, [moveBy]);

  const handleCarouselScroll = useCallback(() => {
    window.clearTimeout(scrollEndTimeoutRef.current);
    scrollEndTimeoutRef.current = window.setTimeout(() => {
      const carousel = carouselRef.current;
      if (!carousel) return;
      if (programmaticScrollRef.current) {
        programmaticScrollRef.current = false;
        window.clearTimeout(programmaticScrollTimeoutRef.current);
        return;
      }

      const slides = [...carousel.querySelectorAll('.home-carousel-slide')];
      if (!slides.length) return;
      const maxScrollLeft = carousel.scrollWidth - carousel.clientWidth;
      if (maxScrollLeft > 0 && carousel.scrollLeft >= maxScrollLeft - 2) {
        activeIndexRef.current = slides.length - 1;
        return;
      }

      activeIndexRef.current = slides.reduce((closestIndex, slide, index) => {
        const closestSlide = slides[closestIndex];
        const closestDistance = Math.abs(closestSlide.offsetLeft - carousel.scrollLeft);
        const distance = Math.abs(slide.offsetLeft - carousel.scrollLeft);
        return distance < closestDistance ? index : closestIndex;
      }, 0);
    }, 120);
  }, []);

  return (
    <>
      <div className="home-carousel-frame">
        <div
          className="home-carousel"
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          role="region"
          aria-label={t('Campus and community images')}
          aria-roledescription={t('carousel')}
        >
          {HOME_CAROUSEL_IMAGES.map(({ src, width, height, alt }, index) => (
            <div className="home-carousel-slide" key={src}>
              <img
                className="home-carousel-image"
                src={src}
                width={width}
                height={height}
                alt={t(alt)}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'low'}
                decoding="async"
              />
            </div>
          ))}
        </div>
        <button
          className="home-carousel-arrow home-carousel-previous"
          type="button"
          aria-label={t('Previous image')}
          onClick={() => moveBy(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <button
          className="home-carousel-arrow home-carousel-next"
          type="button"
          aria-label={t('Next image')}
          onClick={() => moveBy(1)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <div className="home-carousel-title">
        <h1 className="home-welcome-animated">Welcome to <span>Mekdela Amba Campus Gubae</span></h1>
      </div>
    </>
  );
}

function Header({ page }) {
  const { t } = useTranslation();
  const { logoSrc } = useBranding();
  const [menuOpen, setMenuOpen] = useState(false);
  const [socialLinks, setSocialLinks] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    api.systemStatus(controller.signal)
      .then((payload) => setSocialLinks(payload?.socialLinks || payload?.systemStatus?.socialLinks || {}))
      .catch(() => setSocialLinks({}));
    return () => controller.abort();
  }, []);
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const links = [
    { href: '/', label: 'Home', key: 'home' },
    { href: '/about', label: 'About Us', key: 'about' },
    { href: '/contact', label: 'Contact Us', key: 'contact' },
  ];

  return (
    <header className="public-header">
      <div className="public-header-top">
        <div className="public-header-contact" role="group" aria-label={t('Contact information')}>
          <div className="public-header-contact-track">
            {[0, 1].map((copy) => (
              <div className="public-header-contact-copy" key={copy} aria-hidden={copy === 1 ? 'true' : undefined}>
                <a href="mailto:bekelea906@gmail.com" tabIndex={copy === 1 ? -1 : undefined}>
                  <Mail size={15} aria-hidden="true" />
                  bekelea906@gmail.com
                </a>
                <a href="tel:+251986481821" tabIndex={copy === 1 ? -1 : undefined}>
                  <Phone size={15} aria-hidden="true" />
                  0986481821
                </a>
              </div>
            ))}
          </div>
        </div>
        <SocialMediaLinks links={socialLinks} className="public-header-social" marquee />
      </div>
      <div className="public-header-inner">
        <a className="public-brand" href="/" aria-label="Mekdela Amba Campus Gubae homepage">
          <span className="public-brand-mark"><LogoImage src={logoSrc} /></span>
          <span className="public-brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>{t('Student Registration System')}</small></span>
        </a>
        <button
          className="public-menu-toggle"
          type="button"
          aria-label={t(menuOpen ? 'Close navigation menu' : 'Open navigation menu')}
          aria-expanded={menuOpen}
          aria-controls="public-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav id="public-navigation" className={`public-navigation ${menuOpen ? 'public-navigation-open' : ''}`} aria-label={t('Main navigation')}>
          {links.map(({ href, label, key }) => (
            <a key={key} href={href} className={page === key ? 'active' : ''} aria-current={page === key ? 'page' : undefined} onClick={() => setMenuOpen(false)}>{t(label)}</a>
          ))}
          <a className="public-nav-login" href="/login" onClick={() => setMenuOpen(false)}>{t('Login')}</a>
          <a className="public-nav-register" href="/register" onClick={() => setMenuOpen(false)}>{t('Register Student')} <ArrowRight size={15} /></a>
          <PreferenceControls className="public-header-preferences" />
        </nav>
      </div>
    </header>
  );
}

function DepartmentSection() {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    api.publicDepartments(controller.signal)
      .then((items) => {
        setDepartments(items);
        setStatus('loaded');
      })
      .catch((requestError) => {
        if (requestError.name === 'AbortError') return;
        setError(requestError.message);
        setStatus('error');
      });
    return () => controller.abort();
  }, [retry]);

  return (
    <section className="public-section departments-section">
      <div className="public-section-heading">
        <div><p className="public-eyebrow">{t('ACADEMIC DEPARTMENTS')}</p><h1>{t('Departments')}</h1></div>
        <p>{t('Browse active academic departments available in the student registration system.')}</p>
      </div>
      {status === 'loading' && <div className="department-message" role="status"><span className="public-spinner" />{t('Loading departments…')}</div>}
      {status === 'error' && <div className="department-message department-error" role="alert"><span>{t('Departments could not be loaded')}: {error}</span><button type="button" onClick={() => setRetry((attempt) => attempt + 1)}>{t('Retry')}</button></div>}
      {status === 'loaded' && departments.length === 0 && (
        <div className="department-message">{t('Department information has not been added to the system yet.')}</div>
      )}
      {status === 'loaded' && departments.length > 0 && (
        <div className="department-grid">
          {departments.map((department, index) => {
            const Icon = DEPARTMENT_ICONS[index % DEPARTMENT_ICONS.length];
            return <article className="department-card" key={department.id}><span><Icon size={20} /></span><h3>{department.name}</h3></article>;
          })}
        </div>
      )}
    </section>
  );
}

function HomePage() {
  const { t } = useTranslation();
  const accessCards = [
    { title: 'Student Registration', description: 'Create a student account using the existing university reference data.', href: '/register', label: 'Register Student', icon: UserRound, tone: 'blue' },
    { title: 'Shared Login', description: 'Students and administrators sign in through one secure page.', href: '/login', label: 'Sign In', icon: GraduationCap, tone: 'green' },
    { title: 'Academic Departments', description: 'Browse departments configured in the university system.', href: '/departments', label: 'View Departments', icon: BookOpen, tone: 'amber' },
    { title: 'About the Campus', description: 'Learn about the institution and registration system.', href: '/about', label: 'Learn More', icon: ShieldCheck, tone: 'violet' },
  ];
  return (
    <>
      <section className="public-hero">
        <div className="public-hero-inner">
          <HomeImageCarousel />
        </div>
      </section>

      <section className="public-section access-section">
        <div className="public-section-heading">
          <div><p className="public-eyebrow">{t('QUICK ACCESS')}</p></div>
          <p>{t('Choose an existing service to continue.')}</p>
        </div>
        <div className="access-grid">
          {accessCards.map(({ title, description, href, label, icon: Icon, tone }) => (
            <article className="access-card" key={title}>
              <span className={`access-icon ${tone}`}><Icon size={22} /></span>
              <h3>{t(title)}</h3><p>{t(description)}</p>
              <a href={href}>{t(label)}<ArrowRight size={15} /></a>
            </article>
          ))}
        </div>
      </section>

      <section className="public-section features-section">
        <div className="public-section-heading">
          <div><p className="public-eyebrow">{t('STUDENT REGISTRATION SYSTEM')}</p><h2>{t('Designed around essential services')}</h2></div>
        </div>
        <div className="feature-grid">
          {FEATURES.map(({ title, description, icon: Icon }) => (
            <article className="feature-card" key={title}><span><Icon size={19} /></span><div><h3>{t(title)}</h3><p>{t(description)}</p></div></article>
          ))}
        </div>
      </section>
    </>
  );
}

function DepartmentsPage() {
  return (
    <main>
      <DepartmentSection />
    </main>
  );
}

function AboutPage() {
  const { t } = useTranslation();
  return (
    <>
      <main className="public-page-content about-content">
        <h1 className="about-page-title">{t('About Us')}</h1>
        <section className="about-introduction">
          <div><p className="public-eyebrow">{t('STUDENT REGISTRATION SYSTEM')}</p><h2>{t('One place to access essential student services.')}</h2><p>{t('This website connects visitors to the existing student registration workflow, academic department reference data, shared sign-in, and contact form.')}</p><p>{t('Students can register and review their account details, while authorized administrators manage student records through the existing portal.')}</p></div>
        </section>
        <section className="purpose-section">
          <div><p className="public-eyebrow">{t('THE DIGITAL REGISTRATION PLATFORM')}</p><h2>{t('One system for student and administrative workflows.')}</h2><p>{t('The Student Registration System connects its existing React interface to a backend API and PostgreSQL database. Students can register, sign in to review their registration and account details, and authorized administrators can manage student records.')}</p></div>
          <div className="purpose-list">
            <div><CheckCircle2 size={19} /><span><strong>{t('Clear access')}</strong><small>{t('Direct links to existing student and admin portals.')}</small></span></div>
            <div><CheckCircle2 size={19} /><span><strong>{t('Database-managed departments')}</strong><small>{t('Department names are read from the system reference data.')}</small></span></div>
            <div><CheckCircle2 size={19} /><span><strong>{t('Connected workflows')}</strong><small>{t('Registration and account actions use the existing backend API.')}</small></span></div>
          </div>
        </section>
        <section className="mission-vision-section" aria-labelledby="mission-vision-heading">
          <div className="mission-vision-heading">
            <p className="public-eyebrow">{t('OUR PURPOSE')}</p>
            <h2 id="mission-vision-heading">{t('Mission and Vision')}</h2>
          </div>
          <div className="mission-vision-grid">
            <article className="mission-vision-card">
              <span className="mission-vision-icon"><UsersRound size={22} /></span>
              <h3>{t('Our Mission')}</h3>
              <p>{t('To bring together and support the students of Mekdela Amba Campus Gubae through organized registration, strong fellowship, and accessible services that help them grow and serve their community.')}</p>
            </article>
            <article className="mission-vision-card">
              <span className="mission-vision-icon"><Sparkles size={22} /></span>
              <h3>{t('Our Vision')}</h3>
              <p>{t('To see a united, disciplined, and responsible generation of students who succeed in their education and make a positive contribution to society.')}</p>
            </article>
          </div>
        </section>
      </main>
    </>
  );
}

function ContactPage() {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const submissionInProgress = useRef(false);
  const captchaRef = useRef(null);

  useEffect(() => {
    const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (!siteKey) return undefined;
    if (document.getElementById('recaptcha-script')) return undefined;
    const script = document.createElement('script');
    script.id = 'recaptcha-script';
    script.src = 'https://www.google.com/recaptcha/api.js';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (captchaRef.current && window.grecaptcha) {
        window.grecaptcha.render(captchaRef.current, {
          sitekey: siteKey,
          callback: setCaptchaToken,
          'expired-callback': () => setCaptchaToken(''),
        });
      }
    };
    document.head.append(script);
    return undefined;
  }, []);

  function fieldError(field) {
    const error = fieldErrors[field];
    return Array.isArray(error) ? error[0] : error;
  }

  function clearFieldError(field) {
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submitContact(event) {
    event.preventDefault();
    if (submissionInProgress.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const fullName = String(data.get('fullName') || '');
    const mobilePhone = String(data.get('mobilePhone') || '');
    const email = String(data.get('email') || '');
    const message = String(data.get('message') || '');
    const emailInput = form.elements.namedItem('email');
    const localErrors = {};

    if (!/^[\p{L}\p{M} ]{2,}$/u.test(fullName.trim())) {
      localErrors.fullName = 'Enter your name using letters only.';
    } else if (fullName.trim().length > 120) localErrors.fullName = 'Full name must be 120 characters or fewer.';
    if (!/^(09[0-9]{8}|\+2519[0-9]{8})$/.test(mobilePhone)) {
      localErrors.mobilePhone = 'Enter 09XXXXXXXX or +2519XXXXXXXX.';
    }

    if (!email.trim()) localErrors.email = 'Enter your email address.';
    else if (email.trim().length > 254) localErrors.email = 'Email address must be 254 characters or fewer.';
    else if (!emailInput.validity.valid) localErrors.email = 'Enter a valid email address.';

    if (!message.trim()) localErrors.message = 'Enter a message.';
    else if (message.trim().length > 4000) localErrors.message = 'Message must be 4000 characters or fewer.';
    if (!captchaToken) localErrors.captcha = 'Complete CAPTCHA verification.';

    if (Object.keys(localErrors).length) {
      setFieldErrors(localErrors);
      setFeedback({ type: 'error', text: 'Please correct the highlighted fields.' });
      return;
    }

    submissionInProgress.current = true;
    setSending(true);
    setFeedback(null);
    setFieldErrors({});
    try {
      const result = await api.submitContactMessage({
        fullName,
        mobilePhone,
        email,
        message,
        website: String(data.get('contactVerification') || ''),
        captchaToken,
      });
      setFeedback({ type: 'success', text: result.message });
      form.reset();
    } catch (error) {
      setFieldErrors(error.details?.fieldErrors || {});
      setFeedback({ type: 'error', text: error.message });
    } finally {
      submissionInProgress.current = false;
      setSending(false);
    }
  }

  return (
    <>
      <main className="public-page-content contact-content">
        <h1 className="contact-page-title">{t('Contact Us')}</h1>
        <div className="contact-layout">
          <aside className="contact-information">
            <h2>{t('Contact information')}</h2>
            <div className="contact-info-item"><span><Mail size={19} /></span><div><strong>{t('Email')}</strong><a href="mailto:bekelea906@gmail.com">bekelea906@gmail.com</a></div></div>
            <div className="contact-info-item"><span><Phone size={19} /></span><div><strong>{t('Phone')}</strong><a href="tel:+251986481821">0986481821</a></div></div>
            <div className="contact-portal-note"><ShieldCheck size={18} /><p>{t('Need to access the registration system?')}<a href="/login">{t('Open shared sign in')} <ArrowRight size={14} /></a></p></div>
          </aside>
          <section className="contact-form-panel">
            <h2>{t('Send us a message')}</h2>
            {feedback && <div className={`contact-form-alert ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{t(feedback.text)}</div>}
            <form onSubmit={submitContact} noValidate>
              <label className="contact-honeypot" aria-hidden="true">{t('Leave this field empty')}<input name="contactVerification" tabIndex="-1" autoComplete="off" /></label>
              <label>
                {t('Full Name')}
                <input name="fullName" autoComplete="name" maxLength="120" required aria-invalid={Boolean(fieldError('fullName'))} onChange={(event) => {
                  event.target.value = event.target.value.replace(/[^\p{L}\p{M} ]/gu, '');
                  clearFieldError('fullName');
                }} />
                {fieldError('fullName') && <small className="contact-field-error">{t(fieldError('fullName'))}</small>}
              </label>
              <label>
                {t('Mobile Phone')}
                <input name="mobilePhone" type="tel" inputMode="tel" autoComplete="tel" maxLength="13" required aria-invalid={Boolean(fieldError('mobilePhone'))} onChange={(event) => {
                  event.target.value = event.target.value.replace(/[^0-9+]/g, '').slice(0, 13);
                  clearFieldError('mobilePhone');
                }} />
                {fieldError('mobilePhone') && <small className="contact-field-error">{t(fieldError('mobilePhone'))}</small>}
              </label>
              <label>
                {t('Email Address')}
                <input name="email" type="email" autoComplete="email" maxLength="254" required aria-invalid={Boolean(fieldError('email'))} onChange={() => clearFieldError('email')} />
                {fieldError('email') && <small className="contact-field-error">{t(fieldError('email'))}</small>}
              </label>
              <label>
                {t('Message')}
                <textarea name="message" rows="5" maxLength="4000" required aria-invalid={Boolean(fieldError('message'))} onChange={() => clearFieldError('message')} />
                {fieldError('message') && <small className="contact-field-error">{t(fieldError('message'))}</small>}
              </label>
              {import.meta.env.VITE_RECAPTCHA_SITE_KEY && <div ref={captchaRef} />}
              {fieldError('captcha') && <small className="contact-field-error">{t(fieldError('captcha'))}</small>}
              <button className="public-button public-button-primary" type="submit" disabled={sending}>{sending ? t('Submitting…') : t('Send Message')} <Send size={16} /></button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}

export default function PublicSite() {
  const { t } = useTranslation();
  const route = window.location.pathname.replace(/\/+$/, '') || '/';
  const page = route === '/about' ? 'about' : route === '/contact' ? 'contact' : route === '/departments' ? 'departments' : 'home';
  useEffect(() => {
    document.title = `Mekdela Amba Campus Gubae | ${t('Student Registration System')}`;
  }, [t]);

  return (
    <div className="public-site">
      <Header page={page} />
      {page === 'home' ? <HomePage /> : page === 'about' ? <AboutPage /> : page === 'departments' ? <DepartmentsPage /> : <ContactPage />}
      <Footer />
    </div>
  );
}
