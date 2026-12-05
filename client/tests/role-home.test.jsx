import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { auth } from './mocks';
import RoleHome from '../src/pages/RoleHome';

vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth, ROLE_HOME: { user: '/home' } }));

// Paths that exist in App.jsx; every home card must open one of them
const LIVE = ['/communities', '/discussions', '/discussions/new', '/posts/new', '/moderator/reports', '/admin/communities'];

describe('Home page cards', () => {
  it.each(['user', 'moderator', 'admin'])('every card on the %s home page is a link to a live page', (role) => {
    render(<MemoryRouter><RoleHome role={role} /></MemoryRouter>);
    const section = screen.getByRole('heading', { level: 2, name: /discussions|desk|console/i }).closest('section');
    const cards = within(section).getAllByRole('link');
    expect(cards).toHaveLength(4);
    expect(section.querySelectorAll('.action-card:not(a)')).toHaveLength(0);
    for (const card of cards) expect(LIVE).toContain(card.getAttribute('href').split('?')[0]);
  });
});
