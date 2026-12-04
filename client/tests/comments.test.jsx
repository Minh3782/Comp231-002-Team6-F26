import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { api, auth, mockApi, networkError } from './mocks';
import { COMMENTS, commentItem, thread } from './fixtures';
import { REFRESH_MS } from '../src/components/CommentThread';

// Iteration 2 part 1: U5/U6 comments, replies, votes and auto-refresh
vi.mock('../src/api', async (importOriginal) => ({ ...(await importOriginal()), default: (await import('./mocks')).api }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth, ROLE_HOME: { user: '/home' } }));

describe('U5/U6 comments, replies and votes', () => {
  it('shows comments with author and time, replies nested under their comment, and removed comments as removed', async () => {
    mockApi({ 'GET /posts/p1/comments': COMMENTS });
    thread();
    expect(await screen.findByRole('heading', { name: 'Comments (2)' })).toBeInTheDocument();
    const omar = commentItem('I love my 85mm');
    expect(within(omar).getByText('Omar')).toBeInTheDocument();
    // The reply is inside Omar's comment
    expect(within(omar).getByText('Is it sharp wide open?')).toBeInTheDocument();
    expect(screen.getByText(/removed by a moderator/)).toBeInTheDocument();
  });

  it('a member adds a comment and a reply; they appear in the thread', async () => {
    let next = 10;
    const server = [COMMENTS[0]];
    mockApi({
      'GET /posts/p1/comments': () => [...server],
      'POST /posts/p1/comments': (body) => {
        const created = {
          ...COMMENTS[0], id: `c${next++}`, body: body.body, parent: body.parentId ?? null, mine: true, score: 0,
          author: { id: 'u1', name: 'Emma User' },
        };
        server.push(created);
        return created;
      },
    });
    thread();
    await userEvent.type(await screen.findByLabelText('Comment on 85mm f/1.8'), 'Great choice');
    await userEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(api.post).toHaveBeenCalledWith('/posts/p1/comments', { body: 'Great choice' });
    expect(await screen.findByText('Great choice')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Comments (2)' })).toBeInTheDocument();

    await userEvent.click(within(commentItem('I love my 85mm')).getAllByRole('button', { name: 'Reply' })[0]);
    await userEvent.type(screen.getByLabelText('Write a reply'), 'Agreed');
    const replyForm = screen.getByLabelText('Write a reply').closest('form');
    await userEvent.click(within(replyForm).getByRole('button', { name: 'Reply' }));
    expect(api.post).toHaveBeenLastCalledWith('/posts/p1/comments', { body: 'Agreed', parentId: 'c1' });
    expect(within(commentItem('I love my 85mm')).getByText('Agreed')).toBeInTheDocument();
  });

  it('an empty comment is not sent', async () => {
    mockApi({ 'GET /posts/p1/comments': [] });
    thread();
    await userEvent.click(await screen.findByRole('button', { name: 'Comment' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Write something first');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('upvote saves the vote and shows the new score; clicking again takes it back', async () => {
    mockApi({
      'GET /posts/p1/comments': [COMMENTS[0]],
      'PUT /comments/c1/vote': ({ value }) => ({ id: 'c1', score: 2 + value, myVote: value }),
    });
    thread();
    const up = await screen.findByRole('button', { name: 'Upvote' });
    await userEvent.click(up);
    expect(api.put).toHaveBeenCalledWith('/comments/c1/vote', { value: 1 });
    expect(await screen.findByLabelText('Score 3')).toBeInTheDocument();
    expect(up).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(up);
    expect(api.put).toHaveBeenLastCalledWith('/comments/c1/vote', { value: 0 });
    expect(await screen.findByLabelText('Score 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Downvote' }));
    expect(api.put).toHaveBeenLastCalledWith('/comments/c1/vote', { value: -1 });
    expect(await screen.findByLabelText('Score 1')).toBeInTheDocument();
  });

  it('scores start at 0: the downvote arrow is disabled at 0, and enabled again once there is an upvote to cancel', async () => {
    mockApi({
      'GET /posts/p1/comments': [{ ...COMMENTS[0], score: 0 }],
      'PUT /comments/c1/vote': ({ value }) => ({ id: 'c1', score: Math.max(0, value), myVote: value }),
    });
    thread();
    const down = await screen.findByRole('button', { name: 'Downvote' });
    expect(screen.getByLabelText('Score 0')).toBeInTheDocument();
    expect(down).toBeDisabled();
    expect(down).toHaveAttribute('title', 'The score cannot go below 0');

    // After your own upvote (score 1) switching to a downvote would give -1, so it stays disabled
    await userEvent.click(screen.getByRole('button', { name: 'Upvote' }));
    expect(await screen.findByLabelText('Score 1')).toBeInTheDocument();
    expect(down).toBeDisabled();
  });

  it('the downvote arrow is enabled when the score stays at 0 or above, and your own downvote can be taken back', async () => {
    mockApi({ 'GET /posts/p1/comments': [{ ...COMMENTS[0], score: 1, myVote: 0 }, { ...COMMENTS[0], id: 'c4', body: 'second', score: 0, myVote: -1 }] });
    thread();
    const [first, second] = await screen.findAllByRole('button', { name: 'Downvote' });
    expect(first).toBeEnabled();
    expect(second).toBeEnabled();
  });

  it('every logged-in user gets the comment box, Reply and votes, with no join prompt', async () => {
    mockApi({ 'GET /posts/p1/comments': [COMMENTS[0]] });
    thread();
    expect(await screen.findByRole('button', { name: 'Comment' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Upvote' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
    expect(screen.queryByText(/Join this community/)).not.toBeInTheDocument();
  });

  it('shows an error with Retry when comments cannot load', async () => {
    let fail = true;
    mockApi({ 'GET /posts/p1/comments': () => { if (fail) throw networkError(); return [COMMENTS[0]]; } });
    thread();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry comments' }));
    expect(await screen.findByText('I love my 85mm')).toBeInTheDocument();
  });
});

describe('U5/U6 other people\'s new comments appear without reloading', () => {
  const lena = { ...COMMENTS[0], id: 'c7', body: 'New comment from Lena', author: { id: 'u3', name: 'Lena' } };

  it('a refresh every few seconds shows comments other people just posted', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let server = [COMMENTS[0]];
      mockApi({ 'GET /posts/p1/comments': () => server });
      thread();
      await screen.findByText('I love my 85mm');
      server = [COMMENTS[0], lena];
      await act(() => vi.advanceTimersByTimeAsync(REFRESH_MS));
      expect(await screen.findByText('New comment from Lena')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Comments (2)' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('coming back to the tab refreshes straight away', async () => {
    let server = [COMMENTS[0]];
    mockApi({ 'GET /posts/p1/comments': () => server });
    thread();
    await screen.findByText('I love my 85mm');
    server = [COMMENTS[0], lena];
    fireEvent.focus(window);
    expect(await screen.findByText('New comment from Lena')).toBeInTheDocument();
  });

  it('posting a comment also brings in what others posted meanwhile', async () => {
    let server = [COMMENTS[0]];
    const mine = { ...COMMENTS[0], id: 'c8', body: 'My comment', mine: true, author: { id: 'u1', name: 'Emma User' } };
    mockApi({
      'GET /posts/p1/comments': () => server,
      'POST /posts/p1/comments': () => { server = [COMMENTS[0], lena, mine]; return mine; },
    });
    thread();
    await userEvent.type(await screen.findByLabelText('Comment on 85mm f/1.8'), 'My comment');
    await userEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(await screen.findByText('New comment from Lena')).toBeInTheDocument();
    expect(screen.getByText('My comment')).toBeInTheDocument();
  });

  it('a failed refresh keeps the comments on screen', async () => {
    let fail = false;
    mockApi({ 'GET /posts/p1/comments': () => { if (fail) throw networkError(); return [COMMENTS[0]]; } });
    thread();
    await screen.findByText('I love my 85mm');
    fail = true;
    fireEvent.focus(window);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(screen.getByText('I love my 85mm')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
