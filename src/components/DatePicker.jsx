import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

function isSameDay(first, second) {
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
}

function shiftMonth(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function shiftYear(date, amount) {
  return new Date(date.getFullYear() + amount, date.getMonth(), 1);
}

export default function DatePicker({ language, t }) {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [visibleMonth, setVisibleMonth] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 12 });
  const triggerRef = useRef(null);
  const calendarRef = useRef(null);
  const locale = language === 'am' ? 'am-ET' : 'en-US';
  const today = new Date();
  const formatDate = (date, options) => new Intl.DateTimeFormat(locale, options).format(date);
  const displayedDate = formatDate(selectedDate, { month: 'short', day: 'numeric', year: 'numeric' });
  const monthLabel = formatDate(visibleMonth, { month: 'long', year: 'numeric' });
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => (
    formatDate(new Date(2023, 0, index + 1), { weekday: 'short' })
  ));
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const firstVisibleDay = new Date(
      firstOfMonth.getFullYear(),
      firstOfMonth.getMonth(),
      1 - firstOfMonth.getDay(),
    );
    return Array.from({ length: 42 }, (_, index) => (
      new Date(firstVisibleDay.getFullYear(), firstVisibleDay.getMonth(), firstVisibleDay.getDate() + index)
    ));
  }, [visibleMonth]);

  useEffect(() => {
    if (!open) return undefined;
    function updatePosition() {
      const bounds = triggerRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const width = Math.min(320, window.innerWidth - 24);
      const height = 390;
      const left = Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12));
      const needsMoreRoom = window.innerHeight - bounds.bottom < height;
      const top = needsMoreRoom && bounds.top > height
        ? bounds.top - height - 8
        : needsMoreRoom
          ? Math.max(12, window.innerHeight - height - 12)
          : bounds.bottom + 8;
      setPosition({ top, left });
    }
    function closeOnOutsidePointer(event) {
      if (!triggerRef.current?.contains(event.target) && !calendarRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    updatePosition();
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  function chooseDate(date) {
    setSelectedDate(date);
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setOpen(false);
  }

  function chooseToday() {
    const currentDate = new Date();
    setSelectedDate(currentDate);
    setVisibleMonth(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1));
    setOpen(false);
  }

  const calendar = open && createPortal(
    <div
      className="admin-date-calendar"
      id="admin-date-calendar"
      role="dialog"
      aria-label={t('Choose a date')}
      ref={calendarRef}
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
    >
      <div className="admin-date-calendar-header">
        <button type="button" aria-label={t('Previous year')} title={t('Previous year')} onClick={() => setVisibleMonth((month) => shiftYear(month, -1))}><ChevronsLeft size={16} /></button>
        <button type="button" aria-label={t('Previous month')} title={t('Previous month')} onClick={() => setVisibleMonth((month) => shiftMonth(month, -1))}><ChevronLeft size={16} /></button>
        <strong aria-live="polite">{monthLabel}</strong>
        <button type="button" aria-label={t('Next month')} title={t('Next month')} onClick={() => setVisibleMonth((month) => shiftMonth(month, 1))}><ChevronRight size={16} /></button>
        <button type="button" aria-label={t('Next year')} title={t('Next year')} onClick={() => setVisibleMonth((month) => shiftYear(month, 1))}><ChevronsRight size={16} /></button>
      </div>
      <div className="admin-date-calendar-grid" role="group" aria-label={monthLabel}>
        {weekdayLabels.map((weekday, index) => <span className="admin-date-weekday" key={`${weekday}-${index}`}>{weekday}</span>)}
        {calendarDays.map((date) => {
          const todayDate = isSameDay(date, today);
          const selected = isSameDay(date, selectedDate);
          const inVisibleMonth = date.getMonth() === visibleMonth.getMonth();
          return (
            <button
              className={`admin-date-day${inVisibleMonth ? '' : ' outside-month'}${todayDate ? ' today' : ''}${selected ? ' selected' : ''}`}
              type="button"
              key={`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`}
              aria-label={formatDate(date, { dateStyle: 'full' })}
              aria-current={todayDate ? 'date' : undefined}
              aria-pressed={selected}
              onClick={() => chooseDate(date)}
            >
              {formatDate(date, { day: 'numeric' })}
            </button>
          );
        })}
      </div>
      <div className="admin-date-calendar-footer">
        <span>{formatDate(selectedDate, { dateStyle: 'medium' })}</span>
        <button type="button" onClick={chooseToday}>{t('Today')}</button>
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      <button
        className="admin-date"
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="admin-date-calendar"
        onClick={() => {
          if (!open) setVisibleMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
          setOpen((currentlyOpen) => !currentlyOpen);
        }}
      >
        <CalendarDays size={15} aria-hidden="true" />
        {isSameDay(selectedDate, today) ? `${t('Today')}: ${displayedDate}` : displayedDate}
      </button>
      {calendar}
    </>
  );
}
