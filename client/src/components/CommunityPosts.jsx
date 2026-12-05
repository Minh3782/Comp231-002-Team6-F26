import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { formatDateTime } from '../format';

const SEARCH_MAX = 100;

/**
 * Posts panel on the community page.
 * U4: reloads the community's published posts whenever the panel opens.
 * U2: searches previous posts in this community by title or content (Enter or the Search button).
 * `createPostTo` (optional) shows a "Create post" link with this community preselected.
 */
export default function CommunityPosts({ communityId, createPostTo }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [queryError, setQueryError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal, timeout: 15000 };

    async function loadPosts() {
      try {
        const { data } = activeQuery
          ? await api.get('/posts/search', { ...config, params: { communityId, q: activeQuery } })
          : await api.get('/posts', { ...config, params: { communityId, sort: 'newest' } });
        if (!Array.isArray(data)) throw new Error('Invalid post list.');
        if (!controller.signal.aborted) setResult({ communityId, retry, activeQuery, posts: data });
      } catch (err) {
        if (!controller.signal.aborted) {
          const fallback = activeQuery ? 'Unable to search posts. Please try again.' : 'Unable to load community posts.';
          setResult({ communityId, retry, activeQuery, error: errorMessage(err, fallback) });
        }
      }
    }

    void loadPosts();
    return () => controller.abort();
  }, [communityId, retry, activeQuery]);

  const current = result?.communityId === communityId && result.retry === retry && result.activeQuery === activeQuery
    ? result
    : null;

  function search(event) {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setQueryError('Enter words to search for.');
      return;
    }
    if (q.length > SEARCH_MAX) {
      setQueryError(`Search text must be ${SEARCH_MAX} characters or fewer.`);
      return;
    }
    setQueryError('');
    setActiveQuery(q);
  }

  function clearSearch() {
    setQuery('');
    setQueryError('');
    setActiveQuery('');
  }

  return (
    <section className="panel panel-wide" aria-labelledby="community-posts-heading" aria-busy={!current}>
      <div className="panel-head">
        <div>
          <h2 id="community-posts-heading">Posts</h2>
          <p className="muted">{activeQuery ? 'Matching posts, newest first.' : 'Newest posts first.'}</p>
        </div>
        {createPostTo && <Link className="btn btn-primary btn-sm" to={createPostTo}>Create post</Link>}
      </div>

      <form className="post-search" role="search" onSubmit={search}>
        <label htmlFor="post-search-input" className="sr-only">Search posts in this community</label>
        <input
          id="post-search-input"
          type="search"
          placeholder="Search posts in this community"
          value={query}
          maxLength={SEARCH_MAX}
          aria-invalid={Boolean(queryError)}
          aria-describedby={queryError ? 'post-search-error' : undefined}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
        {activeQuery && <button type="button" className="btn btn-ghost btn-sm" onClick={clearSearch}>Clear</button>}
      </form>
      {queryError && <p id="post-search-error" className="field-error" role="alert">{queryError}</p>}

      {!current ? (
        <p className="muted" role="status">{activeQuery ? 'Searching posts…' : 'Loading community posts…'}</p>
      ) : current.error ? (
        <div className="stack">
          <p className="alert alert-error" role="alert">{current.error}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setRetry((value) => value + 1)}>
            {activeQuery ? 'Retry search' : 'Retry posts'}
          </button>
        </div>
      ) : (
        <div className="discussion-grid">
          {current.posts.map((post) => (
            <article key={post.id} className="discussion-card">
              <h3>
                <Link to={`/discussions/${encodeURIComponent(post.discussion)}?${new URLSearchParams({ community: communityId })}`}>
                  {post.title}
                </Link>
              </h3>
              <p className="discussion-body">{post.body}</p>
              <p className="discussion-meta">
                {post.author?.name || 'Unknown member'}
                {post.createdAt && (
                  <> &middot; <time dateTime={post.createdAt}>{formatDateTime(post.createdAt)}</time></>
                )}
                {typeof post.commentCount === 'number' && (
                  <> &middot; {post.commentCount} comment{post.commentCount === 1 ? '' : 's'}</>
                )}
              </p>
            </div>
          ) : (
            <div className="discussion-grid">
              {current.posts.map((post) => (
                <article key={post.id} className="discussion-card">
                  <h3>
                    <Link to={`/discussions/${encodeURIComponent(post.discussion)}?${new URLSearchParams({ community: communityId })}`}>
                      {post.title}
                    </Link>
                  </h3>
                  <p className="discussion-body">{post.body}</p>
                  <p className="discussion-meta">
                    {post.author?.name || 'Unknown member'}
                    {post.createdAt && (
                      <> &middot; <time dateTime={post.createdAt}>{formatDateTime(post.createdAt)}</time></>
                    )}
                    {typeof post.commentCount === 'number' && (
                      <> &middot; {post.commentCount} comment{post.commentCount === 1 ? '' : 's'}</>
                    )}
                  </p>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
