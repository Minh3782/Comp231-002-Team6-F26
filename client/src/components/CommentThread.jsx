import { useCallback, useEffect, useId, useState } from 'react';
import api, { errorMessage } from '../api';
import { formatDateTime } from '../format';

export const COMMENT_MAX = 2000;
// Comments from other people appear without reloading: the thread is fetched again this often while the tab is visible
export const REFRESH_MS = 10_000;
const REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'off-topic', label: 'Off-topic' },
  { value: 'other', label: 'Other' },
];

// Text box + submit button used for new comments and for replies
function CommentForm({ label, submitLabel, placeholder, onSubmit, onCancel, autoFocus }) {
  const id = useId();
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return setError('Write something first.');
    if (text.length > COMMENT_MAX) return setError(`Comments must be ${COMMENT_MAX} characters or fewer.`);
    setBusy(true);
    setError('');
    try {
      await onSubmit(text);
      setBody('');
    } catch (err) {
      setError(errorMessage(err, 'Could not save your comment. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="comment-form" onSubmit={submit}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <textarea id={id} rows={3} value={body} placeholder={placeholder} maxLength={COMMENT_MAX}
        disabled={busy} autoFocus={autoFocus} aria-invalid={Boolean(error)}
        onChange={(event) => setBody(event.target.value)} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  );
}

// U8: choose a reason and submit a report for someone else's comment
function ReportForm({ commentId, onDone, onCancel }) {
  const name = useId();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!reason) return setError('Select a reason before submitting the report.');
    setBusy(true);
    setError('');
    try {
      await api.post(`/comments/${encodeURIComponent(commentId)}/reports`, { reason, details: details.trim() });
      onDone('Report sent. A moderator will review this comment.');
    } catch (err) {
      // Already reported by this user: show the server's message as the outcome
      if (err.response?.status === 409) onDone(errorMessage(err));
      else setError(errorMessage(err, 'Could not send the report. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="report-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>Report comment</legend>
        <div className="report-reasons">
          {REASONS.map((r) => (
            <label key={r.value} className="radio">
              <input type="radio" name={name} value={r.value} checked={reason === r.value}
                onChange={() => { setReason(r.value); setError(''); }} />
              {r.label}
            </label>
          ))}
        </div>
        <label htmlFor={`${name}-details`} className="report-details-label">Details (optional)</label>
        <textarea id={`${name}-details`} rows={2} maxLength={500} value={details}
          onChange={(event) => setDetails(event.target.value)} />
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-sm">{busy ? 'Sending…' : 'Submit report'}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}

function CommentItem({ comment, replies, depth, onReply, onVote, renderReplies }) {
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [voteError, setVoteError] = useState('');
  const [voting, setVoting] = useState(false);

  async function vote(direction) {
    setVoting(true);
    setVoteError('');
    try {
      // Clicking the arrow you already chose takes the vote back
      await onVote(comment.id, comment.myVote === direction ? 0 : direction);
    } catch (err) {
      setVoteError(errorMessage(err, 'Could not save your vote.'));
    } finally {
      setVoting(false);
    }
  }

  const voteDisabled = voting || comment.removed;
  // Scores never go below 0: a downvote is only possible if the score stays at 0 or above.
  // Clicking your own downvote again (to take it back) is always allowed.
  const downvoteBlocked = comment.myVote !== -1 && comment.score - comment.myVote - 1 < 0;

  return (
    <li className={`comment depth-${Math.min(depth, 3)}`} data-testid="comment">
      <div className="comment-row">
        {comment.removed ? <div className="vote" aria-hidden="true" /> : (
        <div className="vote" aria-label="Votes">
          <button type="button" className="vote-btn" aria-label="Upvote" aria-pressed={comment.myVote === 1}
            disabled={voteDisabled} onClick={() => vote(1)}>&#9650;</button>
          <span className="vote-score" aria-label={`Score ${comment.score}`}>{comment.score}</span>
          <button type="button" className="vote-btn" aria-label="Downvote" aria-pressed={comment.myVote === -1}
            title={downvoteBlocked ? 'The score cannot go below 0' : undefined}
            disabled={voteDisabled || downvoteBlocked} onClick={() => vote(-1)}>&#9660;</button>
        </div>
        )}
        <div className="comment-main">
          {comment.removed ? (
            <p className="comment-removed">[This comment was removed by a moderator]</p>
          ) : (
            <>
              <p className="comment-meta">
                <strong>{comment.author?.name || 'Unknown member'}</strong>
                {depth > 0 && <span className="muted"> (reply)</span>}
                {' '}&middot; <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
              </p>
              <p className="comment-body">{comment.body}</p>
              <div className="comment-actions">
                <button type="button" className="link-btn" onClick={() => { setReplying((v) => !v); setReporting(false); }}>
                  Reply
                </button>
                {!comment.mine && !notice && (
                  <button type="button" className="link-btn link-danger" onClick={() => { setReporting((v) => !v); setReplying(false); }}>
                    Report
                  </button>
                )}
              </div>
            </>
          )}
          {voteError && <p className="field-error" role="alert">{voteError}</p>}
          {notice && <p className="alert alert-success" role="status">{notice}</p>}
          {reporting && (
            <ReportForm commentId={comment.id}
              onDone={(message) => { setReporting(false); setNotice(message); }}
              onCancel={() => setReporting(false)} />
          )}
          {replying && (
            <CommentForm label="Write a reply" placeholder="Write a reply…" submitLabel="Reply" autoFocus
              onSubmit={async (text) => { await onReply(text, comment.id); setReplying(false); }}
              onCancel={() => setReplying(false)} />
          )}
        </div>
      </div>
      {replies.length > 0 && <ul className="comment-list">{renderReplies(replies, depth + 1)}</ul>}
    </li>
  );
}

/**
 * Comments and replies for one post (U5 view, U6 comment / reply / vote, U8 report).
 * Every logged-in account can comment, reply, vote and report; joining the community is not required.
 */
export default function CommentThread({ postId, postTitle }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get(`/posts/${encodeURIComponent(postId)}/comments`, { signal: controller.signal, timeout: 15000 })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('Invalid comment list.');
        setResult({ postId, retry, comments: data });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setResult({ postId, retry, error: errorMessage(err, 'Unable to load comments.') });
        }
      });
    return () => controller.abort();
  }, [postId, retry]);

  const current = result?.postId === postId && result.retry === retry ? result : null;
  const comments = current?.comments;
  const loaded = Boolean(comments);

  // Quietly fetch the thread again: new comments, votes and removals by other people show up.
  // Open reply/report forms keep their text because each comment keeps its key (its id).
  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get(`/posts/${encodeURIComponent(postId)}/comments`, { timeout: 15000 });
      if (!Array.isArray(data)) return;
      setResult((prev) => (prev?.postId === postId && prev.comments ? { ...prev, comments: data } : prev));
    } catch {
      // Keep showing what we have; the next refresh tries again
    }
  }, [postId]);

  useEffect(() => {
    if (!loaded) return undefined;
    const tick = () => { if (document.visibilityState === 'visible') void refresh(); };
    const timer = setInterval(tick, REFRESH_MS);
    // Coming back to the tab refreshes straight away
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [loaded, refresh]);
  const visibleCount = comments?.filter((c) => !c.removed).length;

  async function addComment(body, parentId) {
    const { data } = await api.post(`/posts/${encodeURIComponent(postId)}/comments`, { body, ...(parentId && { parentId }) });
    setResult((prev) => ({ ...prev, comments: [...prev.comments, data] }));
    // Also pick up anything other people posted in the meantime
    void refresh();
  }

  async function vote(commentId, value) {
    const { data } = await api.put(`/comments/${encodeURIComponent(commentId)}/vote`, { value });
    setResult((prev) => ({
      ...prev,
      comments: prev.comments.map((c) => (c.id === data.id ? { ...c, score: data.score, myVote: data.myVote } : c)),
    }));
  }

  if (!current) return <p className="muted" role="status">Loading comments…</p>;
  if (current.error) {
    return (
      <div className="stack">
        <p className="alert alert-error" role="alert">{current.error}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setRetry((n) => n + 1)}>Retry comments</button>
      </div>
    );
  }

  // Replies are grouped under the comment they answer; a reply whose parent is missing is shown at the top level
  const ids = new Set(comments.map((c) => c.id));
  const childrenOf = new Map();
  for (const c of comments) {
    const key = c.parent && ids.has(c.parent) ? c.parent : null;
    childrenOf.set(key, [...(childrenOf.get(key) || []), c]);
  }
  const renderList = (list, depth) =>
    list.map((c) => (
      <CommentItem key={c.id} comment={c} replies={childrenOf.get(c.id) || []} depth={depth}
        onReply={addComment} onVote={vote} renderReplies={renderList} />
    ));
  const topLevel = childrenOf.get(null) || [];

  return (
    <div className="comments">
      <h4 className="comments-heading">Comments ({visibleCount})</h4>
      <CommentForm label={`Comment on ${postTitle}`} placeholder="Write a comment…" submitLabel="Comment"
        onSubmit={(text) => addComment(text)} />
      {topLevel.length === 0 ? (
        <p className="muted">No comments yet.</p>
      ) : (
        <ul className="comment-list">{renderList(topLevel, 0)}</ul>
      )}
    </div>
  );
}
