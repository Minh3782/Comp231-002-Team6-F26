import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../format';
import '../styles/discussions.css';
import '../styles/moderator-reports.css';

const REASON_LABELS = { spam: 'Spam', harassment: 'Harassment', 'off-topic': 'Off-topic', other: 'Other' };
const RESOLUTION_LABELS = {
  dismissed: 'Report dismissed',
  comment_removed: 'Comment removed',
  user_banned: 'User banned and comment removed',
};
const ROLE_NAMES = { moderator: 'moderator', admin: 'administrator' };
const ACTIONS = {
  dismiss: { label: 'Dismiss report', done: 'Report dismissed. The comment stays visible.' },
  remove_comment: { label: 'Remove comment', done: 'Comment removed from the discussion.' },
  ban_user: { label: 'Ban user', done: 'User banned. Their comment was removed and they can no longer log in.' },
};

// Story M2: review reported comments and dismiss the report, remove the comment, or ban the author
export default function ModeratorReportsPage() {
  const { user } = useAuth();
  // ?status=resolved opens the Resolved tab (linked from the moderator home page)
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get('status') === 'resolved' ? 'resolved' : 'open');
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  // Which confirmation is open: 'ban', 'role' or ''
  const [confirm, setConfirm] = useState('');
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/moderator/reports', { params: { status }, signal: controller.signal, timeout: 15000 })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('Invalid report list.');
        setResult({ status, retry, reports: data });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setResult({ status, retry, error: errorMessage(err, 'Unable to load reports.') });
      });
    return () => controller.abort();
  }, [status, retry]);

  const current = result?.status === status && result.retry === retry ? result : null;
  const reports = current?.reports || [];
  const selected = reports.find((r) => r.id === selectedId) || reports[0] || null;

  function switchTab(next) {
    setStatus(next);
    setSelectedId('');
    setConfirm('');
    setFeedback(null);
  }

  function select(id) {
    setSelectedId(id);
    setConfirm('');
    setFeedback(null);
  }

  // Moderators and administrators are not banned: either can remove the other's role first.
  // The report stays open, so the moderator can then ban the (now regular) user or choose another action.
  async function removeRole() {
    const author = selected?.comment?.author;
    if (!author) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { data } = await api.delete(`/moderator/users/${encodeURIComponent(author.id)}/role`);
      setFeedback({ type: 'success', text: `${data.message} You can now ban this user if needed.` });
      setConfirm('');
      setRetry((n) => n + 1);
    } catch (err) {
      setFeedback({ type: 'error', text: errorMessage(err, 'Could not remove the role.') });
    } finally {
      setBusy(false);
    }
  }

  async function resolve(action) {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.post(`/moderator/reports/${encodeURIComponent(selected.id)}/resolve`, { action });
      setFeedback({ type: 'success', text: ACTIONS[action].done });
      setConfirm('');
      setSelectedId('');
      // Reload: the report (and any other reports on the same comment) leave the open queue
      setRetry((n) => n + 1);
    } catch (err) {
      setFeedback({ type: 'error', text: errorMessage(err, 'Could not resolve the report.') });
      // Someone else already resolved it: refresh the queue
      if (err.response?.status === 409) setRetry((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const comment = selected?.comment;
  const canBan = comment?.author?.role === 'user' && !comment.author.banned;
  const authorRole = ROLE_NAMES[comment?.author?.role];
  const canRemoveRole = Boolean(authorRole) && comment.author.id !== user.id;

  return (
    <>
      <section className="panel panel-welcome">
        <p className="eyebrow">Moderation</p>
        <h1>Reported comments</h1>
        <p className="muted">Review each report and decide: dismiss it, remove the comment, or ban the user.</p>
      </section>

      <section className="panel panel-wide reports-panel">
        <div className="tabs" role="tablist" aria-label="Report status">
          {['open', 'resolved'].map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={status === tab}
              className={`tab ${status === tab ? 'tab-active' : ''}`} onClick={() => switchTab(tab)}>
              {tab === 'open' ? 'Open' : 'Resolved'}
            </button>
          ))}
        </div>

        {feedback && (
          <p className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
            role={feedback.type === 'success' ? 'status' : 'alert'}>
            {feedback.text}
          </p>
        )}

        {!current ? (
          <p className="muted" role="status">Loading reports…</p>
        ) : current.error ? (
          <div className="stack">
            <p className="alert alert-error" role="alert">{current.error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setRetry((n) => n + 1)}>Retry</button>
          </div>
        ) : reports.length === 0 ? (
          <div className="empty">
            <p>{status === 'open' ? 'No open reports. Nothing needs review right now.' : 'No resolved reports yet.'}</p>
          </div>
        ) : (
          <div className="reports-layout">
            <ul className="report-queue" aria-label={`${status} reports`}>
              {reports.map((r) => (
                <li key={r.id}>
                  <button type="button" className={`report-item ${selected?.id === r.id ? 'report-item-active' : ''}`}
                    aria-current={selected?.id === r.id} onClick={() => select(r.id)}>
                    <strong>{r.comment?.author?.name || 'Unknown member'}</strong>
                    <span className="muted">Reason: {REASON_LABELS[r.reason] || r.reason}</span>
                    <span className="muted report-item-community">{r.community?.name}</span>
                  </button>
                </li>
              ))}
            </ul>

            {selected && (
              <article className="report-detail" aria-labelledby="report-detail-heading">
                <h2 id="report-detail-heading">Report details</h2>
                <blockquote className="report-comment">
                  {comment?.removed && <span className="tag">Removed</span>}
                  {comment?.body || '(comment no longer exists)'}
                </blockquote>
                <dl className="kv">
                  <dt>Author</dt>
                  <dd>
                    {comment?.author?.name || 'Unknown'}
                    {authorRole && <span className="tag">{authorRole}</span>}
                    {comment?.author?.banned && <span className="tag tag-danger">Banned</span>}
                  </dd>
                  <dt>Reason</dt><dd>{REASON_LABELS[selected.reason] || selected.reason}</dd>
                  {selected.details && <><dt>Details</dt><dd>{selected.details}</dd></>}
                  <dt>Reported by</dt><dd>{selected.reporter?.name || 'Unknown'}</dd>
                  <dt>Reported</dt><dd><time dateTime={selected.createdAt}>{formatDateTime(selected.createdAt)}</time></dd>
                  <dt>Community</dt><dd>{selected.community?.name}</dd>
                  <dt>Where</dt>
                  <dd>
                    {selected.discussion ? (
                      <Link to={`/discussions/${encodeURIComponent(selected.discussion.id)}`}>
                        {selected.discussion.title}{selected.post ? ` / ${selected.post.title}` : ''}
                      </Link>
                    ) : 'Unknown'}
                  </dd>
                  {selected.status === 'resolved' && (
                    <>
                      <dt>Decision</dt><dd>{RESOLUTION_LABELS[selected.resolution]}</dd>
                      <dt>Resolved by</dt>
                      <dd>
                        {selected.resolvedBy?.name}
                        {selected.resolvedAt && <> &middot; <time dateTime={selected.resolvedAt}>{formatDateTime(selected.resolvedAt)}</time></>}
                      </dd>
                    </>
                  )}
                </dl>

                {selected.status === 'open' && (
                  confirm === 'role' ? (
                    <div className="alert alert-warn stack" role="group" aria-label="Confirm role removal">
                      <p>
                        Remove the {authorRole} role from {comment?.author?.name}? They become a regular user
                        and lose access to {authorRole} pages at once. The report stays open.
                      </p>
                      <div className="form-actions">
                        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={removeRole}>
                          {busy ? 'Removing…' : 'Confirm role removal'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirm('')}>Cancel</button>
                      </div>
                    </div>
                  ) : confirm === 'ban' ? (
                    <div className="alert alert-warn stack" role="group" aria-label="Confirm ban">
                      <p>Ban {comment?.author?.name}? They will be logged out, cannot log in again, and this comment will be removed.</p>
                      <div className="form-actions">
                        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => resolve('ban_user')}>
                          {busy ? 'Banning…' : 'Confirm ban'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirm('')}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="form-actions">
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => resolve('dismiss')}>
                        {ACTIONS.dismiss.label}
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !comment || comment.removed}
                        onClick={() => resolve('remove_comment')}>
                        {ACTIONS.remove_comment.label}
                      </button>
                      {canRemoveRole ? (
                        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirm('role')}>
                          Remove {authorRole} role
                        </button>
                      ) : (
                        <button type="button" className="btn btn-danger btn-sm" disabled={busy || !canBan}
                          title={canBan ? undefined : 'This account cannot be banned'}
                          onClick={() => setConfirm('ban')}>
                          {ACTIONS.ban_user.label}
                        </button>
                      )}
                    </div>
                  )
                )}
              </article>
            )}
          </div>
        )}
      </section>
    </>
  );
}
