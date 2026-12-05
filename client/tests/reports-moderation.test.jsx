import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { api, auth, httpError, mockApi } from './mocks';
import { COMMENTS, inRouter, thread } from './fixtures';
import ModeratorReportsPage from '../src/pages/ModeratorReportsPage';

// Iteration 2 part 2: U8 report a comment, M2 resolve a content report
vi.mock('../src/api', async (importOriginal) => ({ ...(await importOriginal()), default: (await import('./mocks')).api }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth, ROLE_HOME: { user: '/home' } }));

describe('U8 report a comment', () => {
  it('a report needs a reason; with one it is sent and confirmed', async () => {
    mockApi({
      'GET /posts/p1/comments': COMMENTS.slice(0, 2),
      'POST /comments/c1/reports': (body) => ({ id: 'r1', comment: 'c1', ...body, status: 'open' }),
    });
    thread();
    // Your own comment has no Report button
    await screen.findByText('Is it sharp wide open?');
    expect(screen.getAllByRole('button', { name: 'Report' })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Report' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Select a reason');
    expect(api.post).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('radio', { name: 'Spam' }));
    await userEvent.type(screen.getByLabelText('Details (optional)'), 'Advertising');
    await userEvent.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(api.post).toHaveBeenCalledWith('/comments/c1/reports', { reason: 'spam', details: 'Advertising' });
    expect(await screen.findByText(/A moderator will review this comment/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Report' })).not.toBeInTheDocument();
  });

  it('a repeat report shows the server message instead of an error', async () => {
    mockApi({
      'GET /posts/p1/comments': [COMMENTS[0]],
      'POST /comments/c1/reports': () => { throw httpError(409, 'You have already reported this comment. A moderator will review it.'); },
    });
    thread();
    await userEvent.click(await screen.findByRole('button', { name: 'Report' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Harassment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByRole('status')).toHaveTextContent('already reported');
  });
});

describe('M2 resolve a content report', () => {
  const report = (overrides = {}) => ({
    id: 'r1', reason: 'harassment', details: '', status: 'open', resolution: null, createdAt: '2026-11-07T08:00:00.000Z',
    reporter: { id: 'u1', name: 'Lena' }, resolvedBy: null, resolvedAt: null,
    community: { id: 'c1', name: 'Photography' },
    comment: { id: 'c9', body: 'You are all idiots', removed: false, author: { id: 'u5', name: 'trollx', role: 'user', banned: false } },
    post: { id: 'p1', title: 'Best lens?' }, discussion: { id: 'd1', title: 'Lenses' },
    ...overrides,
  });

  it('shows the queue and report details, and dismissing records the decision with feedback', async () => {
    let open = [report(), report({ id: 'r2', reason: 'spam', comment: { ...report().comment, id: 'c8', body: 'Buy followers', author: { id: 'u6', name: 'spam_bot', role: 'user', banned: false } } })];
    mockApi({
      'GET /moderator/reports': () => open,
      'POST /moderator/reports/r1/resolve': () => { open = open.slice(1); return report({ status: 'resolved', resolution: 'dismissed' }); },
    });
    inRouter(<ModeratorReportsPage />);

    expect(await screen.findByText('You are all idiots')).toBeInTheDocument();
    const queue = screen.getByRole('list', { name: 'open reports' });
    expect(within(queue).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByText('Lena')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lenses / Best lens?' })).toHaveAttribute('href', '/discussions/d1');

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss report' }));
    expect(api.post).toHaveBeenCalledWith('/moderator/reports/r1/resolve', { action: 'dismiss' });
    expect(await screen.findByText(/Report dismissed/)).toBeInTheDocument();
    // The queue reloads and the next report is shown
    expect(await screen.findByText('Buy followers')).toBeInTheDocument();
  });

  it('remove comment sends remove_comment', async () => {
    mockApi({ 'GET /moderator/reports': [report()], 'POST /moderator/reports/r1/resolve': report() });
    inRouter(<ModeratorReportsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove comment' }));
    expect(api.post).toHaveBeenCalledWith('/moderator/reports/r1/resolve', { action: 'remove_comment' });
    expect(await screen.findByText(/Comment removed/)).toBeInTheDocument();
  });

  it('banning asks for confirmation first', async () => {
    mockApi({ 'GET /moderator/reports': [report()], 'POST /moderator/reports/r1/resolve': report() });
    inRouter(<ModeratorReportsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Ban user' }));
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Confirm ban' })).toHaveTextContent('Ban trollx?');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm ban' }));
    expect(api.post).toHaveBeenCalledWith('/moderator/reports/r1/resolve', { action: 'ban_user' });
    expect(await screen.findByText(/User banned/)).toBeInTheDocument();
  });

  it('a moderator\'s comment offers Remove role instead of Ban; after confirming, the user can be banned', async () => {
    const staffAuthor = { id: 'm2', name: 'Other Mod', role: 'moderator', banned: false };
    let author = staffAuthor;
    mockApi({
      'GET /moderator/reports': () => [report({ comment: { ...report().comment, author } })],
      'DELETE /moderator/users/m2/role': () => {
        author = { ...staffAuthor, role: 'user' };
        return { id: 'm2', name: 'Other Mod', role: 'user', message: 'Other Mod is no longer a moderator.' };
      },
    });
    inRouter(<ModeratorReportsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove moderator role' }));
    expect(screen.queryByRole('button', { name: 'Ban user' })).not.toBeInTheDocument();
    expect(api.delete).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Confirm role removal' })).toHaveTextContent('Other Mod');

    await userEvent.click(screen.getByRole('button', { name: 'Confirm role removal' }));
    expect(api.delete).toHaveBeenCalledWith('/moderator/users/m2/role');
    expect(await screen.findByText(/Other Mod is no longer a moderator/)).toBeInTheDocument();
    // The queue reloads with the new role: the report is still open and Ban is now possible
    expect(await screen.findByRole('button', { name: 'Ban user' })).toBeEnabled();
  });

  it('an administrator\'s comment offers Remove administrator role; your own comment offers neither', async () => {
    mockApi({ 'GET /moderator/reports': [report({ comment: { ...report().comment, author: { id: 'a9', name: 'Alice', role: 'admin', banned: false } } })] });
    inRouter(<ModeratorReportsPage />);
    expect(await screen.findByRole('button', { name: 'Remove administrator role' })).toBeEnabled();
    cleanup();

    mockApi({ 'GET /moderator/reports': [report({ comment: { ...report().comment, author: { id: auth.user.id, name: 'Me', role: 'moderator', banned: false } } })] });
    inRouter(<ModeratorReportsPage />);
    expect(await screen.findByRole('button', { name: 'Ban user' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Remove .* role/ })).not.toBeInTheDocument();
  });

  it('shows the server message when the role cannot be removed (last administrator)', async () => {
    mockApi({
      'GET /moderator/reports': [report({ comment: { ...report().comment, author: { id: 'a9', name: 'Alice', role: 'admin', banned: false } } })],
      'DELETE /moderator/users/a9/role': () => { throw httpError(409, 'This is the only administrator, so the role cannot be removed.'); },
    });
    inRouter(<ModeratorReportsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove administrator role' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm role removal' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('only administrator');
  });

  it('shows an empty queue message and the resolved tab with decisions', async () => {
    mockApi({
      'GET /moderator/reports': ({ params }) => (params.status === 'open' ? [] : [report({
        status: 'resolved', resolution: 'user_banned', resolvedBy: { id: 'm1', name: 'Mark' }, resolvedAt: '2026-11-08T08:00:00.000Z',
      })]),
    });
    inRouter(<ModeratorReportsPage />);
    expect(await screen.findByText(/No open reports/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Resolved' }));
    expect(await screen.findByText('User banned and comment removed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss report' })).not.toBeInTheDocument();
  });

  it('a report already resolved by someone else shows the message', async () => {
    mockApi({
      'GET /moderator/reports': [report()],
      'POST /moderator/reports/r1/resolve': () => { throw httpError(409, 'This report has already been resolved.'); },
    });
    inRouter(<ModeratorReportsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss report' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already been resolved'));
  });
});
