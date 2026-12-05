import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../api';
import CommentThread from '../components/CommentThread';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../format';
import '../styles/discussions.css';
import '../styles/comments.css';

// U5: author plus the date and time of day
function Byline({ name, date }) {
  return (
    <p className="discussion-meta">
      {name || 'Unknown member'}
      {date && <> &middot; <time dateTime={date}>{formatDateTime(date)}</time></>}
    </p>
  );
}

function loadErrorMessage(error) {
  const status = error?.response?.status;
  if (status === 404) return 'This discussion could not be found. It may have been removed.';
  if (status === 401) return 'Your session has expired. Please log out and sign in again.';
  if (status === 403) return 'You do not have permission to view this discussion.';
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'Loading this discussion took too long. Check your connection and try again.';
  }
  if (!error?.response && error?.request) {
    return 'Unable to load this discussion. Check your internet connection and try again.';
  }
  if (status >= 500) return 'The discussion could not be loaded right now. Please try again.';
  return errorMessage(error, 'Unable to load this discussion. Please try again.');
}

export default function DiscussionDetailPage() {
  const { discussionId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal, timeout: 15000 };

    async function loadDiscussion() {
      try {
        const [{ data: discussion }, { data: posts }] = await Promise.all([
          api.get(`/discussions/${encodeURIComponent(discussionId)}`, config),
          api.get('/posts', { ...config, params: { discussionId } }),
        ]);
        if (!discussion || typeof discussion.title !== 'string' || !Array.isArray(posts)) {
          throw new Error('Invalid discussion response.');
        }
        // U4: only members see the Create post button (commenting and voting are open to every logged-in account)
        if (controller.signal.aborted) return;
        setResult({ discussionId, retry, discussion, posts, member: false });
        if (user.role !== 'user') return;

        // Membership only controls the Create post link; it must not block reading.
        try {
          const { data: membership } = await api.get(
            `/communities/${encodeURIComponent(discussion.community)}/membership`, config,
          );
          if (!controller.signal.aborted && membership?.member) {
            setResult({ discussionId, retry, discussion, posts, member: true });
          }
        } catch {
          // Leave the link hidden when Membership cannot be confirmed.
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setResult({ discussionId, retry, error: loadErrorMessage(err) });
          controller.abort();
        }
      }
    }

    void loadDiscussion();
    return () => controller.abort();
  }, [discussionId, retry, user.role]);

  // A retry or a different discussion must not display an earlier response.
  const current = result?.discussionId === discussionId && result.retry === retry ? result : null;
  const discussion = current?.discussion;
  const communityId = discussion?.community || searchParams.get('community');
  const backTo = communityId
    ? `/discussions?${new URLSearchParams({ community: communityId })}`
    : '/discussions';

  return (
    <>
      <section className="panel panel-welcome" aria-busy={!current}>
        <div className="panel-head">
          <h1>{discussion?.title || 'Discussion'}</h1>
          <Link className="btn btn-ghost btn-sm" to={backTo}>Back to Discussions</Link>
        </div>
        {!current && <p role="status">Loading discussion…</p>}
        {current?.error && (
          <div className="stack">
            <p className="alert alert-error" role="alert">{current.error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setRetry((value) => value + 1)}>
              Retry
            </button>
          </div>
        )}
        {location.state?.notice && discussion && (
          <p className="alert alert-success" role="status">{location.state.notice}</p>
        )}
        {discussion && (
          <>
            <Byline name={discussion.creator?.name} date={discussion.createdAt} />
            {discussion.content && <p className="discussion-body">{discussion.content}</p>}
          </>
        )}
      </section>

      {discussion && (
        <section className="panel panel-actions" aria-labelledby="discussion-posts-heading">
          <div className="panel-head">
            <h2 id="discussion-posts-heading">Posts</h2>
            {/* U4: open the create-post form with this community and discussion preselected */}
            {user.role === 'user' && current.member && (
              <Link className="btn btn-primary btn-sm"
                to={`/posts/new?${new URLSearchParams({ community: discussion.community, discussion: discussion._id })}`}>
                Create post
              </Link>
            )}
          </div>
          {current.posts.length === 0 ? (
            <div className="empty"><p>No posts yet in this discussion.</p></div>
          ) : (
            current.posts.map((post) => (
              <article key={post.id} className="post-card">
                <h3>{post.title}</h3>
                <Byline name={post.author?.name} date={post.createdAt} />
                <p className="discussion-body">{post.body}</p>
                <CommentThread postId={post.id} postTitle={post.title} />
              </article>
            ))
          )}
        </section>
      )}
    </>
  );
}
