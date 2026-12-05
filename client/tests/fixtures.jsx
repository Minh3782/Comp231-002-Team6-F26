import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CommentThread from '../src/components/CommentThread';

// Shared by the comment, report and moderation tests
export const inRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

export const COMMENTS = [
  { id: 'c1', post: 'p1', parent: null, body: 'I love my 85mm', removed: false, author: { id: 'u2', name: 'Omar' },
    mine: false, score: 2, myVote: 0, createdAt: '2026-11-06T10:00:00.000Z' },
  { id: 'c2', post: 'p1', parent: 'c1', body: 'Is it sharp wide open?', removed: false, author: { id: 'u1', name: 'Emma User' },
    mine: true, score: 0, myVote: 0, createdAt: '2026-11-06T11:00:00.000Z' },
  { id: 'c3', post: 'p1', parent: null, body: '', removed: true, author: null,
    mine: false, score: 0, myVote: 0, createdAt: '2026-11-06T12:00:00.000Z' },
];

export const thread = () => inRouter(<CommentThread postId="p1" postTitle="85mm f/1.8" />);
export const commentItem = (text) => screen.getByText(text).closest('[data-testid="comment"]');
