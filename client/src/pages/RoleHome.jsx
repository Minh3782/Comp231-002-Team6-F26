import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../roles';

/**
 * Home screen per role (rendered inside AppShell, which draws the header and menu).
 * Every card opens a page that exists. Add a card here when a new page ships.
 */
const ROLES = {
  user: {
    title: 'Your discussions',
    intro: 'Catch up on topics you follow and start new conversations.',
    actions: [
      { title: 'Browse communities', text: 'Read community rules, join or leave, and search posts.', to: '/communities' },
      { title: 'Start a discussion', text: 'Ask a question or share an idea with a community.', to: '/discussions/new' },
      { title: 'Create a post', text: 'Publish a post in a discussion of a community you joined.', to: '/posts/new' },
      { title: 'Read discussions', text: 'Open a discussion to read posts, comment, reply and vote.', to: '/discussions' },
    ],
  },
  moderator: {
    title: 'Moderation desk',
    intro: 'Keep conversations respectful: review reported comments and the communities you look after.',
    actions: [
      { title: 'Review reports', text: 'Dismiss reports, remove comments or ban users.', to: '/moderator/reports' },
      { title: 'Resolved reports', text: 'See past decisions and who made them.', to: '/moderator/reports?status=resolved' },
      { title: 'Community rules', text: 'Check the rules of each community you moderate.', to: '/communities' },
      { title: 'Discussions', text: 'Read discussions and their comments.', to: '/discussions' },
      { title: 'Review reports', text: 'Handle comments members have reported.', to: '/moderator/reports' },
      { title: 'Pending posts', text: 'Approve or reject posts waiting for review.' },
      { title: 'Mute a member', text: 'Temporarily restrict members who break the rules.' },
      { title: 'Community rules', text: 'Check the guidelines you enforce.' },
    ],
  },
  admin: {
    title: 'Admin console',
    intro: 'Manage communities, moderators and reported content.',
    actions: [
      { title: 'Manage communities', text: 'Create or delete communities.', to: '/admin/communities' },
      { title: 'Assign moderators', text: 'Choose who moderates each community.', to: '/admin/communities' },
      { title: 'Review reports', text: 'Handle reported comments in every community.', to: '/moderator/reports' },
      { title: 'Discussions', text: 'Read discussions and their comments.', to: '/discussions' },
    ],
  },
};

export default function RoleHome({ role }) {
  const { user } = useAuth();
  const cfg = ROLES[role];
  const label = ROLE_LABELS[role];

  return (
    <>
      <section className="panel panel-welcome">
        <p className="eyebrow">{label} home</p>
        <h1>Hi {user.name.split(' ')[0]}, welcome back</h1>
        <p className="muted">{cfg.intro}</p>
      </section>

      <section className="panel panel-actions" aria-labelledby="qa-title">
        <h2 id="qa-title">{cfg.title}</h2>
        <div className="action-grid">
          {cfg.actions.map((a) => (
            <Link key={a.title} to={a.to} className="action-card action-link">
              <h3>{a.title}</h3>
              <p className="muted">{a.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="panel panel-activity">
        <h2>Recent activity</h2>
        <div className="empty">
          <p>Nothing here yet. Activity will show up once discussions are live.</p>
        </div>
      </section>

      <aside className="panel panel-account">
        <h2>Your account</h2>
        <dl className="kv">
          <dt>Name</dt><dd>{user.name}</dd>
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Role</dt><dd>{label}</dd>
        </dl>
      </aside>
    </>
  );
}
