import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Code2,
  GraduationCap,
  Leaf,
  LockKeyhole,
  Mail,
  MapPin,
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

function CampusImage() {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <div className={`campus-visual ${unavailable ? 'campus-visual-fallback' : ''}`}>
      {!unavailable && (
        <img
          src="https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1600&q=85"
          alt="Illustrative university campus architecture"
          onError={() => setUnavailable(true)}
        />
      )}
      <div className="campus-visual-shade" />
      <div className="campus-image-note">Illustrative campus image</div>
    </div>
  );
}

function Header({ page }) {
  const [menuOpen, setMenuOpen] = useState(false);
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
      <div className="public-header-inner">
        <a className="public-brand" href="/" aria-label="Mekdela Amba Campus Gubae homepage">
          <span className="public-brand-mark"><GraduationCap size={25} /></span>
          <span className="public-brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Registration System</small></span>
        </a>
        <button
          className="public-menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="public-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav id="public-navigation" className={`public-navigation ${menuOpen ? 'public-navigation-open' : ''}`} aria-label="Main navigation">
          {links.map(({ href, label, key }) => (
            <a key={key} href={href} className={page === key ? 'active' : ''} aria-current={page === key ? 'page' : undefined} onClick={() => setMenuOpen(false)}>{label}</a>
          ))}
          <a className="public-nav-login" href="/login" onClick={() => setMenuOpen(false)}>Login</a>
          <a className="public-nav-register" href="/register" onClick={() => setMenuOpen(false)}>Register Student <ArrowRight size={15} /></a>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="public-footer">
      <div className="public-footer-main">
        <div className="public-footer-brand">
          <a className="public-brand" href="/">
            <span className="public-brand-mark"><GraduationCap size={25} /></span>
            <span className="public-brand-copy"><strong>Mekdela Amba Campus Gubae</strong><small lang="am">መቅደላ አምባ ግቢ ጉባኤ</small><small>Student Registration System</small></span>
          </a>
          <p>Access the existing student registration and administration services.</p>
        </div>
        <div className="public-footer-column">
          <h2>Quick Links</h2>
          <a href="/">Home</a><a href="/about">About Us</a><a href="/contact">Contact Us</a>
        </div>
        <div className="public-footer-column">
          <h2>Student Services</h2>
          <a href="/register">Student Registration</a><a href="/login">Sign In</a>
        </div>
        <div className="public-footer-column">
          <h2>Administration</h2>
          <p>Administrators use the shared sign-in page.</p>
        </div>
      </div>
      <div className="public-footer-bottom">
        <span>© {new Date().getFullYear()} Mekdela Amba Campus Gubae</span>
        <span>Student Registration System</span>
      </div>
    </footer>
  );
}

function DepartmentSection({ compact = false }) {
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
    <section className={`public-section departments-section ${compact ? 'departments-compact' : ''}`} id="departments">
      {status === 'loading' && <div className="department-message" role="status"><span className="public-spinner" />Loading departments…</div>}
      {status === 'error' && <div className="department-message department-error" role="alert"><span>Departments could not be loaded: {error}</span><button type="button" onClick={() => setRetry((attempt) => attempt + 1)}>Retry</button></div>}
      {status === 'loaded' && departments.length === 0 && (
        <div className="department-message">Department information has not been added to the system yet.</div>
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
  const accessCards = [
    { title: 'Student Registration', description: 'Create a student account using the existing university reference data.', href: '/register', label: 'Register Student', icon: UserRound, tone: 'blue' },
    { title: 'Shared Login', description: 'Students and administrators sign in through one secure page.', href: '/login', label: 'Sign In', icon: GraduationCap, tone: 'green' },
    { title: 'Academic Departments', description: 'Browse departments configured in the university system.', href: '#departments', label: 'View Departments', icon: BookOpen, tone: 'amber' },
    { title: 'About the Campus', description: 'Learn about the institution and registration system.', href: '/about', label: 'Learn More', icon: ShieldCheck, tone: 'violet' },
  ];
  return (
    <>
      <section className="public-hero">
        <div className="public-hero-inner">
          <div className="public-hero-copy">
            <p className="public-eyebrow"><span /> STUDENT REGISTRATION SYSTEM</p>
            <h1>Welcome to <span>Mekdela Amba Campus Gubae</span></h1>
            <p className="public-hero-subtitle">A clear starting point for student registration and academic services.</p>
            <p className="public-hero-description">Explore academic departments, register as a student, and access your university services through our secure Student Registration System.</p>
            <div className="public-hero-actions">
              <a className="public-button public-button-primary" href="/register">Register Student <ArrowRight size={17} /></a>
              <a className="public-button public-button-secondary" href="/about">Learn More <ChevronRight size={17} /></a>
            </div>
          </div>
          <CampusImage />
        </div>
      </section>

      <section className="public-section access-section">
        <div className="public-section-heading">
          <div><p className="public-eyebrow">QUICK ACCESS</p><h2>Where would you like to go?</h2></div>
          <p>Choose an existing service to continue.</p>
        </div>
        <div className="access-grid">
          {accessCards.map(({ title, description, href, label, icon: Icon, tone }) => (
            <article className="access-card" key={title}>
              <span className={`access-icon ${tone}`}><Icon size={22} /></span>
              <h3>{title}</h3><p>{description}</p>
              <a href={href}>{label}<ArrowRight size={15} /></a>
            </article>
          ))}
        </div>
      </section>

      <section className="public-about-preview">
        <div className="about-preview-icon"><BookOpen size={24} /></div>
        <div><p className="public-eyebrow">ABOUT THE CAMPUS</p><h2>About Mekdela Amba Campus Gubae</h2><p>This website provides a clear starting point for the Student Registration System. Browse academic departments, register as a student, sign in to existing services, or send a message through the contact form.</p></div>
        <a className="public-text-link" href="/about">About Us <ArrowRight size={16} /></a>
      </section>

      <DepartmentSection />

      <section className="public-section features-section">
        <div className="public-section-heading">
          <div><p className="public-eyebrow">STUDENT REGISTRATION SYSTEM</p><h2>Designed around essential services</h2></div>
          <p>Features available through the existing application.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map(({ title, description, icon: Icon }) => (
            <article className="feature-card" key={title}><span><Icon size={19} /></span><div><h3>{title}</h3><p>{description}</p></div></article>
          ))}
        </div>
      </section>

      <section className="public-cta">
        <div><p className="public-eyebrow">CONTINUE TO STUDENT SERVICES</p><h2>Ready to Access Student Services?</h2><p>Use your existing student or administrator account to access the registration system.</p></div>
        <div><a className="public-button public-button-white" href="/login">Sign In <ArrowRight size={16} /></a><a className="public-button public-button-outline" href="/register">Register Student</a></div>
      </section>
    </>
  );
}

function AboutPage() {
  return (
    <>
      <PageIntro eyebrow="ABOUT US" title="About Mekdela Amba Campus Gubae" description="A clear introduction to the Student Registration System and its academic services." />
      <main className="public-page-content">
        <section className="about-introduction">
          <div><p className="public-eyebrow">STUDENT REGISTRATION SYSTEM</p><h2>One place to access essential student services.</h2><p>This website connects visitors to the existing student registration workflow, academic department reference data, shared sign-in, and contact form.</p><p>Students can register and review their account details, while authorized administrators manage student records through the existing portal.</p></div>
        </section>
        <section className="purpose-section">
          <div><p className="public-eyebrow">THE DIGITAL REGISTRATION PLATFORM</p><h2>One system for student and administrative workflows.</h2><p>The Student Registration System connects its existing React interface to a backend API and PostgreSQL database. Students can register, sign in to review their registration and account details, and authorized administrators can manage student records.</p></div>
          <div className="purpose-list">
            <div><CheckCircle2 size={19} /><span><strong>Clear access</strong><small>Direct links to existing student and admin portals.</small></span></div>
            <div><CheckCircle2 size={19} /><span><strong>Database-managed departments</strong><small>Department names are read from the system reference data.</small></span></div>
            <div><CheckCircle2 size={19} /><span><strong>Connected workflows</strong><small>Registration and account actions use the existing backend API.</small></span></div>
          </div>
        </section>
        <DepartmentSection compact />
      </main>
      <section className="about-page-cta"><h2>Explore the student services</h2><p>Register a student account or sign in to the appropriate dashboard.</p><div><a className="public-button public-button-primary" href="/register">Register Student <ArrowRight size={16} /></a><a className="public-text-link" href="/login">Sign in <ChevronRight size={16} /></a></div></section>
    </>
  );
}

function ContactPage() {
  const [feedback, setFeedback] = useState(null);
  const [honeypot, setHoneypot] = useState('');
  const [sending, setSending] = useState(false);

  async function submitContact(event) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSending(true);
    setFeedback(null);
    try {
      const result = await api.submitContactMessage({
        fullName: String(data.get('fullName') || ''),
        email: String(data.get('email') || ''),
        subject: String(data.get('subject') || ''),
        message: String(data.get('message') || ''),
        website: honeypot,
      });
      setFeedback({ type: 'success', text: result.message });
      form.reset();
      setHoneypot('');
    } catch (error) {
      setFeedback({ type: 'error', text: error.message });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageIntro eyebrow="CONTACT US" title="We're glad you're here." description="Find the right next step or send a message through the contact form." />
      <main className="public-page-content contact-content">
        <section className="contact-welcome">
          <span><Mail size={24} /></span><div><p className="public-eyebrow">GET IN TOUCH</p><h2>How can we help?</h2><p>For student account access, use the existing student portal. Official university address, email, and phone details have not been verified for publication here.</p></div>
        </section>
        <div className="contact-layout">
          <aside className="contact-information">
            <h2>Contact information</h2>
            <p>Verified contact details are not currently available on this website.</p>
            <div className="contact-info-empty"><span><Mail size={19} /></span><div><strong>Email</strong><small>Not published</small></div></div>
            <div className="contact-info-empty"><span><MapPin size={19} /></span><div><strong>Address</strong><small>Not published</small></div></div>
            <div className="contact-info-empty"><span><Phone size={19} /></span><div><strong>Phone</strong><small>Not published</small></div></div>
            <div className="contact-portal-note"><ShieldCheck size={18} /><p>Need to access the registration system?<a href="/login">Open shared sign in <ArrowRight size={14} /></a></p></div>
          </aside>
          <section className="contact-form-panel">
            <h2>Send us a message</h2>
            <p className="contact-form-status">Messages are stored for administrator review; they are not emailed. Please do not include sensitive information.</p>
            {feedback && <div className={`contact-form-alert ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}
            <form onSubmit={submitContact}>
              <label className="contact-honeypot" aria-hidden="true">Leave this field empty<input name="website" tabIndex="-1" autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} /></label>
              <label>Full Name<input name="fullName" autoComplete="name" maxLength="120" required /></label>
              <label>Email Address<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
              <label>Subject<input name="subject" maxLength="160" required /></label>
              <label>Message<textarea name="message" rows="5" maxLength="4000" required /></label>
              <button className="public-button public-button-primary" type="submit" disabled={sending}>{sending ? 'Submitting…' : 'Send Message'} <Send size={16} /></button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}

function PageIntro({ eyebrow, title, description }) {
  return   <section className="public-page-intro"><div><p className="public-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div></section>;
}

export default function PublicSite() {
  const route = window.location.pathname.replace(/\/+$/, '') || '/';
  const page = route === '/about' ? 'about' : route === '/contact' ? 'contact' : 'home';
  useEffect(() => {
    document.title = 'Mekdela Amba Campus Gubae | Student Registration System';
  }, []);

  return (
    <div className="public-site">
      <Header page={page} />
      {page === 'home' ? <HomePage /> : page === 'about' ? <AboutPage /> : <ContactPage />}
      <Footer />
    </div>
  );
}
