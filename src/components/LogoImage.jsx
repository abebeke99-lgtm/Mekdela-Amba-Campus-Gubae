import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export default function LogoImage({ src, alt = 'Mekdela Amba Campus Gubae logo', className = '' }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`logo-image-button ${className}`}
        aria-label="View logo full screen"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <img src={src} alt={alt} />
      </button>
      {open && (
        <div
          className="logo-fullscreen"
          role="dialog"
          aria-modal="true"
          aria-label="Logo full-screen view"
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            className="logo-fullscreen-close"
            aria-label="Close full-screen logo"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
            }}
          >
            <X size={24} />
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
