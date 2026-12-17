import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { api } from './services/api.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';

const PAGE_SIZE = 25;

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function AdminContactMessages() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.adminContactMessages({ page, pageSize: PAGE_SIZE, signal: controller.signal })
      .then(({ items: messages, total: messageCount }) => {
        if (controller.signal.aborted) return;
        setItems(messages);
        setTotal(messageCount);
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, retry]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const end = Math.min(page * PAGE_SIZE, total);

  return (
    <section className="admin-contact-messages admin-analytics-panel" aria-labelledby="admin-contact-messages-title">
      <header>
        <h2 id="admin-contact-messages-title">{t('Contact Messages')}</h2>
        <p>{t('Messages submitted through the public contact form.')}</p>
      </header>
      {error && (
        <div className="admin-contact-error" role="alert">
          <span>{t(error)}</span>
          <button className="admin-secondary" type="button" onClick={() => setRetry((value) => value + 1)}>{t('Retry')}</button>
        </div>
      )}
      {loading && <p className="admin-analytics-message" role="status">{t('Loading contact messages…')}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="admin-analytics-message">{t('No contact messages have been submitted.')}</p>
      )}
      {!error && items.length > 0 && (
        <ul className="admin-recent-list admin-contact-messages-list">
          {items.map((item) => (
            <li key={item.id}>
              <span className="admin-recent-avatar"><Mail size={16} /></span>
              <span className="admin-recent-details">
                <strong>{item.fullName}</strong>
                {item.mobilePhone && <a href={`tel:${item.mobilePhone}`}>{t('Mobile Phone')}: {item.mobilePhone}</a>}
                <a href={`mailto:${item.email}`}>{item.email}</a>
                <span className="admin-contact-body">{item.message}</span>
              </span>
              <time dateTime={item.submittedAt}>{formatDate(item.submittedAt)}</time>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && total > 0 && (
        <footer className="admin-table-footer">
          <span>{t('Showing')} <strong>{start} {t('to')} {end}</strong> {t('of')} <strong>{total}</strong> {t('messages')}</span>
          <div>
            <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>{t('Previous')}</button>
            <span>{t('Page')} {page} {t('of')} {pageCount}</span>
            <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount}>{t('Next')}</button>
          </div>
        </footer>
      )}
    </section>
  );
}
