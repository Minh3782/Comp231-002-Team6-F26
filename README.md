# Community Discussion (MERN)

A community discussion web app where users, moderators and administrators can log in, join communities and talk things through.

- **M**ongoDB: database (Mongoose models in `server/src/models/`)
- **E**xpress + **N**ode.js: REST API in `server/` (port 5001)
- **R**eact (Vite): web frontend in `client/` (port 5173)

> **New to the project?** [`docs/Developer_Handover_Guide.docx`](docs/Developer_Handover_Guide.docx) explains the setup and conventions. It was written on 12 November 2026; several of its "to do" steps have since been completed (see [Project status](#project-status)).

## Quick start
Requires **Node.js 20+** (built with Node 24) and a MongoDB database.

```bash
git clone https://github.com/Minh3782/Community_Discussion.git
cd Community_Discussion
npm run install:all                   # installs root, server and client packages
cp server/.env.example server/.env    # then set SESSION_SECRET and MONGO_URI (see below)
npm run dev                           # starts API + frontend together
```

Open http://localhost:5173. The app opens on the login page.

- `SESSION_SECRET` must be a long random string, e.g. the output of `openssl rand -hex 32`.
- `MONGO_URI` is your database: a local MongoDB (`mongodb://127.0.0.1:27017/community_discussion`) or the team's MongoDB Atlas connection string.
- The server will not start without either of them. **Never commit `server/.env`** (it is in `.gitignore`).

The Vite dev server forwards `/api/*` to the Express server, so the browser sees one origin. Port 5001 is used because macOS reserves 5000; if you change `PORT`, also change the proxy in `client/vite.config.js`.

## Scripts (project root)
| Command | What it does |
|---|---|
| `npm run install:all` | Install all dependencies |
| `npm run dev` | Run API and frontend together |
| `npm run server` / `npm run client` | Run just one of them |
| `npm run build` | Production build of the frontend (`client/dist`) |
| `npm test` | Run the API tests, then the frontend tests (see [Tests](#tests)) |
| `npm test --prefix server` / `npm test --prefix client` | Run just one of them |
| `npm run lint --prefix client` | Lint the frontend (oxlint) |
| `npm run seed:sample --prefix server` | Add sample data: 5 communities with rules and moderators, 10 extra accounts, discussions, posts, comments with replies, votes and reports (see [Sample data](#sample-data)) |
| `npm run seed:discussions --prefix server` | Add a "Test Community" with 3 test discussions (safe to re-run) |

## Project status
Iteration 1 stories:

| Story | Status |
|---|---|
| C1 Log in and registration: register, log in/out, forgot/reset password, 5-minute lockout | Done |
| A1 Manage communities and moderators (`/admin/communities`) | Done |
| U1 Browse and join communities | Done (`/communities`, `/communities/:communityId`: rules, discussions, posts, Join/Leave) |
| U3 Start a discussion (`/discussions`, `/discussions/new`) | Done |
| U4 Create a post | Done (`/posts/new`, member role only; community and discussion preselected when opened from their pages; published posts appear on the community page) |
| U5 View a discussion | Done (`/discussions/:discussionId`: posts newest first with author, date and time, comments under each post, error messages with Retry) |

Iteration 2 stories:

| Story | Status |
|---|---|
| U6 Participate in comments | Done: comment on a post, reply to a comment, upvote/downvote (one vote per user; click again to take it back). Scores start at 0 and never go below 0: a downvote that would make the score negative is refused and its arrow is disabled. The thread refreshes every 10 seconds (and when you return to the tab), so other people's new comments appear without reloading. Every logged-in account, no need to join the community |
| U8 Report a comment | Done: Report on someone else's comment, choose Spam / Harassment / Off-topic / Other, optional details |
| M2 Resolve a content report | Done (`/moderator/reports`): open and resolved tabs; dismiss, remove comment, or ban user (with confirmation). Moderators see their own communities, administrators see all. Moderators and administrators are not banned: on their comments the screen offers "Remove role" instead, then the ban |
| U2 Search previous posts | Done: search box in the Posts panel of the community page (title or content, case-insensitive) |

Platform:

| Area | Status |
|---|---|
| User database | Done (MongoDB) |
| Shared app layout and menu (`AppShell`) | Done. Menu items for pages not built yet are greyed out |
| Session storage | **Not done**: express-session MemoryStore, so everyone is logged out when the server restarts. See `TODO(database)` in `server/src/app.js` and handover guide step 5.5 |
| Automated tests | API acceptance tests for every Iteration 1 and 2 story (61 tests) and frontend page tests (29 tests) |

## Tests
```bash
npm test                    # both suites
npm test --prefix server    # API acceptance tests
npm test --prefix client    # frontend tests
```

**Frontend tests** (`client/tests/`, vitest + jsdom + Testing Library) render the pages with the API mocked, so they need no server or database. They cover the create-post preselection, timestamps with time, the offline error and Retry on a discussion, comments/replies/votes, reporting, search and the moderator report screen. Run them with `npm test --prefix client`.

**API tests** (`server/tests/`): the tests use a temporary in-memory MongoDB, so they never touch the database in `server/.env`. The first run downloads a MongoDB binary and takes longer. To use your own database instead, set `TEST_MONGO_URI`; its database name must contain `test`, because **the tests delete that database when they finish**.

`vite` is listed in the server's devDependencies because vitest needs it. Keep it there: without it, `npm install` can drop vitest's native packages from `package-lock.json`, and the tests fail with "Cannot find native binding".

## Sample data
```bash
npm run seed:sample --prefix server            # local database (localhost / 127.0.0.1)
npm run seed:sample --prefix server -- --yes   # any other database, e.g. the team's Atlas
```
Adds to the database in `MONGO_URI`. Without `--yes` it will not write to a database that is not on your machine, so nobody fills the shared Atlas database by accident. Safe to run again: it only creates what is missing and never deletes or changes data.

| What | Details |
|---|---|
| Communities | Photography, Gaming, Cooking, Study Group, Music, each with a description and rules |
| Moderators | Mark Moderator (Photography, Study Group), Alex Moreno (Gaming, Cooking), Nina Okafor (Cooking, Study Group); Music has none |
| Accounts | lena@, omar@, priya@, jordan@, mei@, carlos@, trollx@, spam@sample.com (users), alex.mod@, nina.mod@sample.com (moderators); password `Password123!` |
| Content | 8 discussions, 12 posts, 18 comments and replies, 21 votes, spread over the last three weeks |
| Reports | 4 open (spam and harassment in Photography and Gaming), 2 resolved (one comment removed, one dismissed) |

Emma (user@demo.com) has joined Photography, Cooking and Study Group, so she can post there straight away, and can try Join on Gaming and Music. The data follows the app rules: post authors are members, scores are never below 0, and every report points at a real comment (checked by `server/tests/sample-data.test.js`).

## Log in (story C1)
Demo accounts, created when the server starts if they do not exist yet:

| Role | Name | Email | Password | Home screen |
|---|---|---|---|---|
| User | Emma User | user@demo.com | Password123! | /home |
| Moderator | Mark Moderator | moderator@demo.com | Password123! | /moderator |
| Administrator | Alice Admin | admin@demo.com | Password123! | /admin |

- **Register**: creates a regular user; duplicate emails are rejected (409), in any letter case. Moderators/admins cannot self-register.
- **Lockout**: 5 wrong passwords lock the account for 5 minutes (423 + countdown in the UI).
- **Forgot password**: emails a one-time reset link valid for 15 minutes. With no `SMTP_HOST` in `server/.env`, the email is printed in the server terminal instead.
- **Sessions**: httpOnly cookie `sid` (express-session); logout destroys the session.

## Structure
```
server/
  scripts/seedDiscussions.js  test community + discussions (npm run seed:discussions)
  src/
    server.js / app.js  entry point + Express app (sessions, routes, errors)
    config/db.js        MongoDB connection (server stops if it fails)
    data/userStore.js   user lookups used by auth + demo account seeding
    models/             User, Community, Membership, Discussion, Post, Comment, CommentVote, Report
    controllers/        auth, adminCommunity, community, discussion, membership, post, comment, moderator
    routes/             Express routers (auth, admin, communities, discussions, posts, comments, moderator)
    middleware/         error handling, requireAuth (loads req.user) / requireRole
    utils/              httpError (status + message), mailer (SMTP or console)
  tests/                API acceptance tests per story + shared helpers
  vitest.config.js      test settings
client/src/
  App.jsx             routes (opens on /login)
  api.js              axios instance + errorMessage()
  roles.js            role display names
  context/            AuthContext (current user, login, logout, ROLE_HOME)
  format.js           formatDateTime (date + time of day, viewer's locale)
  components/         AppShell (header + menu), AuthLayout, CommentThread, CommunityPosts,
                      Field, JoinLeaveButton, Logo, ProtectedRoute
  pages/              Login, Register, ForgotPassword, ResetPassword, RoleHome,
                      AdminCommunities, Communities, Community, CreatePost,
                      Discussions, DiscussionDetail, NewDiscussion, ModeratorReports
  styles/             auth, shell, admin-communities, communities, create-post,
                      discussions, comments, moderator-reports (CSS Grid, responsive)
client/tests/         frontend tests (vitest + jsdom), mocks.js holds the API mock
docs/
  Developer_Handover_Guide.docx
```

## Design
Minimal, light mode, green theme. Colours, radius and spacing are tokens at the top of `client/src/index.css`. Layouts use CSS Grid with breakpoints at 1000px, 800px and 500px. Every logged-in page renders inside `AppShell`, which draws the header and the role menu; add new pages to its `NAV` list. Each role's home page (`RoleHome.jsx`) shows four cards, and every card links to a page that exists. The logo (two speech bubbles) is in `client/src/components/Logo.jsx` and `client/public/favicon.svg`.

## API
All routes except auth and health require a logged-in session (401 otherwise). Invalid IDs return 400, unknown IDs 404.

**Auth (C1)**

| Method | Path | Description |
|---|---|---|
| POST | /api/auth/register | `{ name, email, password }` → 201, 400 invalid, 409 if the email exists |
| POST | /api/auth/login | `{ email, password }` → sets session cookie; 401 wrong, 423 locked |
| POST | /api/auth/logout | ends the session |
| GET | /api/auth/me | current user (401 if not logged in) |
| POST | /api/auth/forgot-password | `{ email }` → sends reset link (same reply whether or not the email exists) |
| POST | /api/auth/reset-password | `{ token, password }` |
| GET | /api/health | health check |

**Admin (A1, administrators only, 403 for other roles)**

| Method | Path | Description |
|---|---|---|
| GET | /api/admin/communities | communities with their moderators |
| POST | /api/admin/communities | `{ name, description?, rules? }` → 201, 409 if the name exists |
| GET | /api/admin/moderator-candidates | users with the moderator role |
| PUT | /api/admin/communities/:communityId/moderators/:userId | assign a moderator (400 if the user is not a moderator) |
| DELETE | /api/admin/communities/:communityId | 204; 409 if it has memberships or discussions |

**Communities and discussions (U1, U3, U5)**

| Method | Path | Description |
|---|---|---|
| GET | /api/communities | all communities (name, description, rules) |
| GET | /api/communities/:communityId | one community |
| GET | /api/communities/:communityId/discussions | its discussions, newest first, with creator name |
| POST | /api/communities/:communityId/discussions | `{ title, content }` → 201; 400 if either is missing |
| GET | /api/communities/memberships/mine | `{ communities: [ids] }` the logged-in user has joined |
| GET | /api/communities/:communityId/membership | `{ community, member }`: is the logged-in user a member? |
| POST | /api/communities/:communityId/membership | Join. 201 joined, 200 already a member |
| DELETE | /api/communities/:communityId/membership | Leave. 200 `{ member: false }`, also when not a member |
| GET | /api/discussions | discussions in the communities the user has joined, for the create-post form (user role only, else 403) |
| GET | /api/discussions/:discussionId | one discussion with its creator name |

**Posts (U4, U5)**

| Method | Path | Description |
|---|---|---|
| POST | /api/posts | Publish a post; **must be a member of the community** (else 403). `{ title, body, discussionId, communityId? }` → 201 post. 400 with `fields` (per-field messages) if title/body/discussion is missing or invalid, or the discussion is not in `communityId`. Title max 200, body max 10000 characters. Author is always the logged-in user. |
| GET | /api/posts | List posts by timestamp. `?discussionId=` or `?communityId=` (exactly one), `&sort=newest` (default) or `oldest`. Returns up to 100 posts. |
| GET | /api/posts/search | U2. `?communityId=&q=` → posts in that community whose title or content contains `q` (case-insensitive, plain text), newest first. 400 if `q` is empty or over 100 characters, or `communityId` is missing. |

Post shape: `{ id, title, body, author: { id, name }, discussion, community, commentCount, createdAt, updatedAt }`. `commentCount` counts visible (not removed) comments and replies.

**Comments, votes and reports (U6, U8)**

| Method | Path | Description |
|---|---|---|
| GET | /api/posts/:postId/comments | All comments and replies on a post, oldest first. Any signed-in user. |
| POST | /api/posts/:postId/comments | `{ body, parentId? }` → 201. `parentId` makes it a reply (must be on the same post, not removed). Any logged-in account (joining the community is not required). Body max 2000 characters. |
| PUT | /api/comments/:commentId/vote | `{ value: 1 \| -1 \| 0 }` → `{ id, score, myVote }`. One vote per user per comment; 0 takes it back. Any logged-in account; 409 on a removed comment, and 409 for a downvote that would take the score below 0. The score returned is never below 0. |
| POST | /api/comments/:commentId/reports | `{ reason: spam \| harassment \| off-topic \| other, details? }` → 201. 400 without a valid reason or on your own comment, 409 if you already have an open report on it or it was removed. Any signed-in user. |

Comment shape: `{ id, post, parent, body, removed, author: { id, name }, mine, score, myVote, createdAt }`. A removed comment keeps its place in the thread with `body: ''` and `author: null`.

**Moderation (M2, moderators and administrators; 403 for users)**

| Method | Path | Description |
|---|---|---|
| GET | /api/moderator/reports | `?status=open` (default, oldest first) or `resolved` (newest first). Moderators get reports from the communities they moderate, administrators get all. |
| GET | /api/moderator/reports/:reportId | One report (403 if it is in a community you do not moderate). |
| POST | /api/moderator/reports/:reportId/resolve | `{ action: dismiss \| remove_comment \| ban_user }`. 409 if already resolved. `remove_comment` and `ban_user` remove the comment and resolve every other open report on it. `ban_user` also bans the author (user accounts only; 400 for moderators/admins, remove their role first). |
| DELETE | /api/moderator/users/:userId/role | Moderators and administrators remove each other's role: the account becomes a regular user at once, and a former moderator is removed from every community it moderated. 400 for your own role or an account that is already a user, 409 for the last administrator. |

**Banned accounts**: a banned user cannot log in (403 "This account has been banned.", shown only after a correct password) and any open session stops working at once (every request answers 403 and the app returns to the login page).

## Contributing
Work on a feature branch and open a pull request into `main`:

```bash
git checkout main && git pull
git checkout -b feature/<short-name>
# ...changes...
git push -u origin feature/<short-name>
```

Before opening the pull request, run the linter and `npm test`, and re-check the login acceptance tests (handover guide, Section 9). Add any new setting to `server/.env.example` with a dummy value.
