import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { api, auth, httpError, mockApi, networkError } from './mocks';
import CreatePostPage from '../src/pages/CreatePostPage';
import DiscussionDetailPage from '../src/pages/DiscussionDetailPage';
import { formatDateTime } from '../src/format';

vi.mock('../src/api', async (importOriginal) => ({ ...(await importOriginal()), default: (await import('./mocks')).api }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth, ROLE_HOME: { user: '/home' } }));

function renderAt(path, element, routePath) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={routePath} element={element} />
        <Route path="/discussions/:id" element={<p>Discussion page opened</p>} />
        <Route path="/communities/:id" element={<p>Community page opened</p>} />
        <Route path="/home" element={<p>Home page opened</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const ELIGIBLE = [
  { id: 'd1', title: 'Introduce yourself', community: { id: 'c1', name: 'Photography' } },
  { id: 'd2', title: 'Best lenses', community: { id: 'c1', name: 'Photography' } },
  { id: 'd3', title: 'Favourite games', community: { id: 'c2', name: 'Gaming' } },
];

describe('U4 create-post form preselects the community and discussion (gap 1)', () => {
  const openForm = (query) => {
    mockApi({ 'GET /discussions': ELIGIBLE, 'POST /posts': (body) => ({ id: 'p1', ...body }) });
    renderAt(`/posts/new${query}`, <CreatePostPage />, '/posts/new');
  };

  it('preselects both from ?community=&discussion= and returns to the discussion after publishing', async () => {
    openForm('?community=c1&discussion=d2');
    expect(await screen.findByLabelText('Community')).toHaveValue('c1');
    expect(screen.getByLabelText('Discussion')).toHaveValue('d2');

    await userEvent.type(screen.getByLabelText('Title'), 'Hello');
    await userEvent.type(screen.getByLabelText('Content'), 'My first post');
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(api.post).toHaveBeenCalledWith('/posts', { title: 'Hello', body: 'My first post', discussionId: 'd2' });
    expect(await screen.findByText('Discussion page opened')).toBeInTheDocument();
  });

  it('preselects only the community from ?community=, leaving the discussion to choose', async () => {
    openForm('?community=c2');
    expect(await screen.findByLabelText('Community')).toHaveValue('c2');
    const discussion = screen.getByLabelText('Discussion');
    expect(discussion).toHaveValue('');
    expect(within(discussion).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Select a discussion', 'Favourite games']);
  });

  it('finds the community from the discussion alone', async () => {
    openForm('?discussion=d3');
    expect(await screen.findByLabelText('Community')).toHaveValue('c2');
    expect(screen.getByLabelText('Discussion')).toHaveValue('d3');
  });

  it('explains when the community has not been joined, and preselects nothing', async () => {
    openForm('?community=c9&discussion=d9');
    expect(await screen.findByText(/only post in communities you have joined/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Community')).toHaveValue('');
  });

  it('starts empty when opened from the menu, and Cancel goes home', async () => {
    openForm('');
    expect(await screen.findByLabelText('Community')).toHaveValue('');
    expect(screen.queryByRole('status', { name: /joined/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Home page opened')).toBeInTheDocument();
  });
});

const DISCUSSION = {
  _id: 'd1', title: 'Best lens for portraits?', content: 'Share your setup', community: 'c1',
  creator: { name: 'Lena' }, createdAt: '2026-11-05T14:37:00.000Z',
};
const POSTS = [{
  id: 'p1', title: '85mm f/1.8', body: 'Love it', discussion: 'd1', community: 'c1',
  author: { id: 'u2', name: 'Omar' }, createdAt: '2026-11-06T09:41:00.000Z', commentCount: 0,
}];

function discussionRoutes(overrides = {}) {
  return {
    'GET /discussions/d1': DISCUSSION,
    'GET /posts': POSTS,
    'GET /communities/c1/membership': { community: 'c1', member: true },
    'GET /posts/p1/comments': [],
    ...overrides,
  };
}

describe('U5 view a discussion', () => {
  it('shows the post timestamp with the time of day, not only the date (gap 2)', async () => {
    mockApi(discussionRoutes());
    renderAt('/d/d1', <DiscussionDetailPage />, '/d/:discussionId');

    const expected = formatDateTime(POSTS[0].createdAt);
    expect(expected).toMatch(/\d:\d\d/); // the format includes hours and minutes
    const time = await screen.findByText(expected);
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', POSTS[0].createdAt);
    expect(screen.getByText(formatDateTime(DISCUSSION.createdAt))).toBeInTheDocument();
  });

  it('shows an internet-connection error when offline, and Retry loads the discussion (gap 4)', async () => {
    let online = false;
    mockApi(discussionRoutes({
      'GET /discussions/d1': () => {
        if (!online) throw networkError();
        return DISCUSSION;
      },
    }));
    renderAt('/d/d1', <DiscussionDetailPage />, '/d/:discussionId');

    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
    online = true;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: DISCUSSION.title })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('85mm f/1.8')).toBeInTheDocument();
  });

  it('shows a not-found message for a removed discussion', async () => {
    mockApi(discussionRoutes({ 'GET /discussions/d1': () => { throw httpError(404, 'Discussion not found.'); } }));
    renderAt('/d/d1', <DiscussionDetailPage />, '/d/:discussionId');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be found');
  });

  it('links members to the create-post form with the community and discussion preselected', async () => {
    mockApi(discussionRoutes());
    renderAt('/d/d1', <DiscussionDetailPage />, '/d/:discussionId');
    const link = await screen.findByRole('link', { name: 'Create post' });
    expect(link).toHaveAttribute('href', '/posts/new?community=c1&discussion=d1');
  });

  it('hides the create-post link from non-members', async () => {
    mockApi(discussionRoutes({ 'GET /communities/c1/membership': { community: 'c1', member: false } }));
    renderAt('/d/d1', <DiscussionDetailPage />, '/d/:discussionId');
    await screen.findByText('85mm f/1.8');
    expect(screen.queryByRole('link', { name: 'Create post' })).not.toBeInTheDocument();
  });
});

describe('U4 published post shows on the community page', () => {
  it('lists posts returned for the community, newest first, with author and comment count', async () => {
    const { default: CommunityPosts } = await import('../src/components/CommunityPosts');
    mockApi({ 'GET /posts': (config) => (config.params.communityId === 'c1' ? POSTS : []) });
    renderAt('/c', <CommunityPosts communityId="c1" />, '/c');
    expect(await screen.findByRole('link', { name: '85mm f/1.8' })).toHaveAttribute('href', '/discussions/d1?community=c1');
    expect(screen.getByText(/Omar/)).toHaveTextContent('0 comments');
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/posts', expect.objectContaining({
      params: { communityId: 'c1', sort: 'newest' },
    })));
  });
});
