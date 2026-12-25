import { useEffect, useState } from 'react';
import { Mail, Archive, Trash2 } from 'lucide-react';
import { api } from './services/api.js';
import { useTranslation } from './i18n/TranslationProvider.jsx';

const PAGE_SIZE = 25;

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function AdminContactMessages() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replyingId, setReplyingId] = useState('');
  const [reply, setReply] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.adminContactMessages({ page, pageSize: PAGE_SIZE, search, status, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems(result.items);
          setTotal(result.total);
          setUnread(result.unread);
        }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, search, status, retry]);

  async function updateStatus(item, messageStatus) {
    try {
      await api.setAdminContactMessageStatus(item.id, messageStatus);
      setRetry((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function sendReply(item) {
    if (!reply.trim()) return;
    try {
      await api.replyAdminContactMessage(item.id, reply.trim());
      setReplyingId('');
      setReply('');
      setRetry((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteMessage(item) {
    if (!window.confirm(t('Delete this contact message?'))) return;
    try {
      await api.deleteAdminContactMessage(item.id);
      setRetry((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <section className="admin-contact-messages admin-analytics-panel" aria-labelledby="admin-contact-messages-title">
      <header>
        <h2 id="admin-contact-messages-title">{t('Contact Messages')}</h2>
        <p>{t('Messages submitted through the public contact form.')}</p>
        <strong>{total} {t('messages')} · {unread} {t('unread')}</strong>
      </header>
      <div className="admin-contact-toolbar">
        <input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} placeholder={t('Search name, email, or phone')} />
        <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">All statuses</option>
          {['New', 'Read', 'Replied', 'Archived'].map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      {error && <div className="admin-contact-error" role="alert"><span>{t(error)}</span><button type="button" onClick={() => setRetry((value) => value + 1)}>{t('Retry')}</button></div>}
      {loading && <p className="admin-analytics-message" role="status">{t('Loading contact messages…')}</p>}
      {!loading && items.length === 0 && <p className="admin-analytics-message">{t('No contact messages have been submitted.')}</p>}
      {!loading && items.map((item) => (
        <article className="admin-contact-message" key={item.id}>
          <div>
            <strong>{item.fullName}</strong>
            <span>{item.email} · {item.mobilePhone}</span>
            <time dateTime={item.submittedAt}>{formatDate(item.submittedAt)}</time>
            <b>{item.messageStatus}</b>
          </div>
          <p>{item.message}</p>
          <div className="admin-contact-actions">
            <button type="button" onClick={() => updateStatus(item, item.messageStatus === 'Read' ? 'New' : 'Read')}>{t('Mark Read')}</button>
            <button type="button" onClick={() => setReplyingId(replyingId === item.id ? '' : item.id)}><Mail size={15} />{t('Reply')}</button>
            <button type="button" onClick={() => updateStatus(item, 'Archived')}><Archive size={15} />{t('Archive')}</button>
            <button type="button" className="delete" onClick={() => deleteMessage(item)}><Trash2 size={15} />{t('Delete')}</button>
          </div>
          {replyingId === item.id && (
            <div className="admin-contact-reply">
              <textarea value={reply} onChange={(event) => setReply(event.target.value)} maxLength={4000} />
              <button type="button" onClick={() => sendReply(item)} disabled={!reply.trim()}>{t('Send Reply')}</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
