import './social-media.css';

const icons = {
  telegram: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.7 3.5 18.8 20c-.2 1-.8 1.2-1.6.7l-4.4-3.2-2.1 2c-.2.2-.4.4-.8.4l.3-4.5 8.2-7.4c.4-.3-.1-.5-.5-.2L5.7 14.5.9 13c-1-.3-1-.9.2-1.4L20.2 4c.8-.3 1.5.2 1.5-.5Z" fill="currentColor" /></svg>
  ),
  youtube: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" fill="currentColor" /></svg>
  ),
  whatsapp: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5A11.8 11.8 0 0 0 12.1 0C5.7 0 .5 5.2.5 11.6c0 2 .5 4 1.5 5.7L.4 24l6.9-1.8a11.6 11.6 0 0 0 5.5 1.4h.1c6.4 0 11.6-5.2 11.6-11.6 0-3.1-1.2-6-3.4-8.2ZM12.8 21.7h-.1a9.7 9.7 0 0 1-4.9-1.3l-.3-.2-4.1 1 1.1-4-.3-.3A9.7 9.7 0 1 1 12.8 21.7Zm5.3-7.3c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.2-.2.3-.8.9-1 1.1-.2.2-.4.2-.7.1a8 8 0 0 1-2.4-1.5 8.8 8.8 0 0 1-1.6-2c-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.5 0-.7l-.9-2.1c-.2-.5-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.2-1.2 2.9s1.2 3.3 1.4 3.5c.2.2 2.4 3.7 5.8 5.2.8.3 1.5.5 2 .7.8.3 1.6.2 2.2.1.7-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.3-.7-.4Z" fill="currentColor" /></svg>
  ),
  facebook: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1C0 18.1 4.4 23.1 10.1 24v-8.4H7.1v-3.5h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 1-2 1.9v2.3h3.4l-.5 3.5h-2.9V24C19.6 23.1 24 18.1 24 12.1Z" fill="currentColor" /></svg>
  ),
  linkedin: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.4V9h3.4v1.6h.1a3.8 3.8 0 0 1 3.4-1.9c3.7 0 4.4 2.4 4.4 5.6v6.2h-.3ZM5.3 7.4a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2Zm1.8 13.1H3.5V9h3.6v11.5ZM22.2 0H1.8C.8 0 0 .8 0 1.8v20.4C0 23.2.8 24 1.8 24h20.4c1 0 1.8-.8 1.8-1.8V1.8C24 .8 23.2 0 22.2 0Z" fill="currentColor" /></svg>
  ),
};

export default function SocialMediaLinks({ links = {}, className = '', marquee = true }) {
  const platforms = [
    ['whatsapp', 'WhatsApp'],
    ['facebook', 'Facebook'],
    ['linkedin', 'LinkedIn'],
    ['telegram', 'Telegram'],
    ['youtube', 'YouTube'],
  ];
  if (!marquee) {
    return (
      <div className={`social-media-static ${className}`.trim()} aria-label="Social media links">
        {platforms.map(([key, label]) => {
          const configured = Boolean(links[key]);
          const content = (
            <>
              {icons[key]}
              <span className="social-media-tooltip">{configured ? label : `${label}: URL not configured`}</span>
            </>
          );
          return configured ? (
            <a key={key} className={`social-media-link ${key}`} href={links[key]} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>{content}</a>
          ) : (
            <span key={key} className={`social-media-link ${key} unconfigured`} title={`${label}: URL not configured`} aria-label={`${label}: URL not configured`} aria-disabled="true">{content}</span>
          );
        })}
      </div>
    );
  }
  return (
    <div className={`social-media-marquee ${className}`.trim()} aria-label="Social media links">
      <div className="social-media-track">
        {[0, 1].map((copy) => (
          <div className="social-media-copy" key={copy} aria-hidden={copy === 1 ? 'true' : undefined}>
            {platforms.map(([key, label]) => {
              const configured = Boolean(links[key]);
              const content = (
                <>
                  {icons[key]}
                  <span className="social-media-tooltip">{configured ? label : `${label}: URL not configured`}</span>
                </>
              );
              return configured ? (
                <a key={key} className={`social-media-link ${key}`} href={links[key]} target="_blank" rel="noopener noreferrer" title={label} aria-label={label} tabIndex={copy === 1 ? -1 : undefined}>{content}</a>
              ) : (
                <span key={key} className={`social-media-link ${key} unconfigured`} title={`${label}: URL not configured`} aria-label={`${label}: URL not configured`} aria-disabled="true">{content}</span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
