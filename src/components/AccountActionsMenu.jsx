import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MoreVertical, Pause, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n/TranslationProvider.jsx';
import './account-actions-menu.css';

export default function AccountActionsMenu({
  account,
  disabled = false,
  onActivate,
  onDeactivate,
  onDelete,
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const nextActive = !account.isActive;

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (event.type === 'keydown' && event.key === 'Escape') setOpen(false);
      else if (event.type === 'scroll' || event.type === 'resize') setOpen(false);
      else if (event.type === 'mousedown'
        && !menuRef.current?.contains(event.target)
        && !triggerRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('keydown', dismiss);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  function toggle(event) {
    if (open) {
      setOpen(false);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const menuWidth = 180;
    const menuHeight = 94;
    setPosition({
      top: bounds.bottom + menuHeight + 8 > window.innerHeight
        ? Math.max(8, bounds.top - menuHeight - 4)
        : bounds.bottom + 4,
      left: Math.max(8, Math.min(bounds.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
    setOpen(true);
  }

  function run(action) {
    setOpen(false);
    action?.();
  }

  return (
    <div className="account-actions-menu">
      <button
        ref={triggerRef}
        type="button"
        aria-label={t('More account actions for {name}', { name: account.name })}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('More account actions')}
        disabled={disabled}
        onClick={toggle}
      >
        <MoreVertical />
      </button>
      {open && createPortal(
        <div ref={menuRef} className="account-actions-dropdown" role="menu" style={position}>
          <button
            type="button"
            role="menuitem"
            className={nextActive ? 'activate' : 'deactivate'}
            disabled={disabled || (!nextActive && account.isProtected)}
            onClick={() => run(nextActive ? onActivate : onDeactivate)}
          >
            {nextActive ? <Check size={16} /> : <Pause size={16} />}
            {t(nextActive ? 'Activate' : 'Deactivate')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="delete"
            disabled={disabled || account.isProtected}
            onClick={() => run(onDelete)}
          >
            <Trash2 size={16} />
            {t('Delete')}
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
