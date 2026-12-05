import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { api, auth, mockApi, networkError } from './mocks';
import { inRouter } from './fixtures';
import CommunityPosts from '../src/components/CommunityPosts';

// Iteration 2 part 3: U2 search previous posts
vi.mock('../src/api', async (importOriginal) => ({ ...(await importOriginal()), default: (await import('./mocks')).api }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth, ROLE_HOME: { user: '/home' } }));

describe('U2 search previous posts', () => {
  const POSTS = [
    { id: 'p1', title: 'Best lens for portraits?', body: 'Advice', discussion: 'd1', community: 'c1',
      author: { name: 'Lena' }, createdAt: '2026-11-01T10:00:00.000Z', commentCount: 12 },
    { id: 'p2', title: 'Cheap lens recommendations', body: 'Budget', discussion: 'd1', community: 'c1',
      author: { name: 'Omar' }, createdAt: '2026-11-02T10:00:00.000Z', commentCount: 1 },
  ];
  const routes = {
    'GET /posts': POSTS,
    'GET /posts/search': ({ params }) => POSTS.filter((p) => p.title.toLowerCase().includes(params.q.toLowerCase())),
  };

  it('Enter searches the selected community and shows matching posts; Clear goes back to all posts', async () => {
    mockApi(routes);
    inRouter(<CommunityPosts communityId="c1" />);
    await screen.findByText('Cheap lens recommendations');

    await userEvent.type(screen.getByLabelText('Search posts in this community'), 'portraits{Enter}');
    expect(api.get).toHaveBeenLastCalledWith('/posts/search', expect.objectContaining({ params: { communityId: 'c1', q: 'portraits' } }));
    expect(await screen.findByRole('heading', { name: /Results for .portraits. \(1\)/ })).toBeInTheDocument();
    expect(screen.queryByText('Cheap lens recommendations')).not.toBeInTheDocument();
    expect(screen.getByText(/12 comments/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(await screen.findByText('Cheap lens recommendations')).toBeInTheDocument();
  });

  it('shows the empty-results message when nothing matches', async () => {
    mockApi(routes);
    inRouter(<CommunityPosts communityId="c1" />);
    await userEvent.type(screen.getByLabelText('Search posts in this community'), 'xyzabc');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText("No posts found for 'xyzabc'. Try different words.")).toBeInTheDocument();
  });

  it('empty input is not searched', async () => {
    mockApi(routes);
    inRouter(<CommunityPosts communityId="c1" />);
    await screen.findByText('Cheap lens recommendations');
    await userEvent.type(screen.getByLabelText('Search posts in this community'), '   {Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter words to search for');
    expect(api.get).not.toHaveBeenCalledWith('/posts/search', expect.anything());
  });

  it('a failed search shows an error with Retry', async () => {
    mockApi({ ...routes, 'GET /posts/search': () => { throw networkError(); } });
    inRouter(<CommunityPosts communityId="c1" />);
    await userEvent.type(screen.getByLabelText('Search posts in this community'), 'lens{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    expect(screen.getByRole('button', { name: 'Retry search' })).toBeInTheDocument();
  });
});
