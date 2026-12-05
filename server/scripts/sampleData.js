/**
 * Sample data for demos and manual testing: users, communities, moderators, memberships,
 * discussions, posts, comments with replies, votes and reports (open and resolved).
 *
 * seedSample() is safe to run again: every record is looked up first and only created when missing.
 * Run it with `npm run seed:sample --prefix server` (see scripts/seedSample.js).
 * The data follows the app's rules: authors of posts are members of the community,
 * comment scores never go below 0, and every report points at a real comment.
 */
import bcrypt from 'bcryptjs';
import Comment from '../src/models/Comment.js';
import CommentVote from '../src/models/CommentVote.js';
import Community from '../src/models/Community.js';
import Discussion from '../src/models/Discussion.js';
import Membership from '../src/models/Membership.js';
import Post from '../src/models/Post.js';
import Report from '../src/models/Report.js';
import User from '../src/models/User.js';
import { seedDemoUsers } from '../src/data/userStore.js';

export const SAMPLE_PASSWORD = 'Password123!';

// Keys are short names used below; demo accounts already exist (user@demo.com etc.)
const PEOPLE = {
  emma: { email: 'user@demo.com' },
  mark: { email: 'moderator@demo.com' },
  alice: { email: 'admin@demo.com' },
  lena: { name: 'Lena Park', email: 'lena@sample.com', role: 'user' },
  omar: { name: 'Omar Haddad', email: 'omar@sample.com', role: 'user' },
  priya: { name: 'Priya Nair', email: 'priya@sample.com', role: 'user' },
  jordan: { name: 'Jordan Lee', email: 'jordan@sample.com', role: 'user' },
  mei: { name: 'Mei Chen', email: 'mei@sample.com', role: 'user' },
  carlos: { name: 'Carlos Diaz', email: 'carlos@sample.com', role: 'user' },
  trollx: { name: 'trollx', email: 'trollx@sample.com', role: 'user' },
  spam: { name: 'spam_bot', email: 'spam@sample.com', role: 'user' },
  alex: { name: 'Alex Moreno', email: 'alex.mod@sample.com', role: 'moderator' },
  nina: { name: 'Nina Okafor', email: 'nina.mod@sample.com', role: 'moderator' },
};

const COMMUNITIES = [
  {
    name: 'Photography',
    description: 'Cameras, lenses, editing and sharing your best shots.',
    rules: '1. Be respectful.\n2. No spam or self-promotion.\n3. Stay on topic.\n4. Credit other photographers.',
    moderators: ['mark'],
    members: ['emma', 'lena', 'omar', 'priya', 'trollx', 'spam'],
  },
  {
    name: 'Gaming',
    description: 'PC, console and mobile games: news, tips and finding teammates.',
    rules: '1. No cheating or exploit sharing.\n2. Mark spoilers.\n3. Be kind to new players.',
    moderators: ['alex'],
    members: ['jordan', 'carlos', 'omar', 'trollx'],
  },
  {
    name: 'Cooking',
    description: 'Recipes, techniques and kitchen questions for every level.',
    rules: '1. Share full ingredient lists.\n2. No food shaming.\n3. Allergy warnings where relevant.',
    moderators: ['alex', 'nina'],
    members: ['emma', 'mei', 'carlos', 'priya'],
  },
  {
    name: 'Study Group',
    description: 'Study tips, exam preparation and course questions for students.',
    rules: '1. Do not post exam answers.\n2. Help each other.\n3. Cite your sources.',
    moderators: ['mark', 'nina'],
    members: ['emma', 'lena', 'jordan', 'mei', 'spam'],
  },
  {
    name: 'Music',
    description: 'Instruments, gear, theory and new music recommendations.',
    rules: '1. Be respectful of all genres.\n2. No piracy links.',
    moderators: [],
    members: ['omar', 'priya'],
  },
];

// Each discussion: [community, title, opening message, creator, days ago, posts]
// Each post: [title, body, author, days ago, comments]
// Each comment: [author, body, { votes: { name: 1 | -1 }, replies: [...], removedBy }]
const DISCUSSIONS = [
  ['Photography', 'Lenses', 'Which lens do you use most, and why?', 'lena', 20, [
    ['Best lens for portraits?', 'Looking for a 50mm or 85mm for portraits. What do you use?', 'lena', 19, [
      ['omar', 'I love my 85mm f/1.8. Sharp and the background blur is great.', {
        votes: { lena: 1, priya: 1, emma: 1 },
        replies: [['lena', 'Thanks! Is it sharp wide open?', { votes: { omar: 1 },
          replies: [['omar', 'Slightly soft at f/1.8, very sharp from f/2.2.', { votes: { lena: 1 } }]] }]],
      }],
      ['priya', 'A 50mm is cheaper and still very sharp. Good place to start.', { votes: { emma: 1, lena: 1 } }],
      ['spam', 'Buy cheap followers now!!! Visit my profile.', { votes: { trollx: 1, omar: -1 } }],
    ]],
    ['Cheap lens recommendations', 'What is the best lens under $200?', 'emma', 12, [
      ['lena', 'Look at the 50mm f/1.8 from any brand. Usually around $150.', { votes: { emma: 1 } }],
      ['trollx', 'You are all idiots for buying cheap gear.', {}],
    ]],
  ]],
  ['Photography', 'Editing workflow', 'Share how you edit your photos, from import to export.', 'priya', 15, [
    ['Lightroom presets: worth it?', 'Do you use presets or edit every photo by hand?', 'priya', 14, [
      ['emma', 'I start from a preset and then adjust exposure per photo.', { votes: { priya: 1 } }],
    ]],
    ['Sunset shots from the bay', 'Took these last night. Any tips on getting the colours right?', 'omar', 3, []],
  ]],
  ['Gaming', 'Looking for teammates', 'Post your game, platform and time zone here.', 'jordan', 10, [
    ['Ranked duo partner (EU evenings)', 'Gold rank, playing most weekday evenings. Anyone?', 'jordan', 9, [
      ['carlos', 'I am on most evenings too. Add me!', { votes: { jordan: 1 } }],
      ['trollx', 'Nobody wants to play with a gold player lol.', {}],
    ]],
  ]],
  ['Gaming', 'Indie games worth playing', 'Small games with big ideas. What should we try?', 'carlos', 6, [
    ['Hidden gems from this year', 'I loved a small puzzle game about lighthouses. Others?', 'carlos', 5, [
      ['omar', 'Seconding this, finished it in one weekend.', { votes: { carlos: 1 } }],
    ]],
  ]],
  ['Cooking', 'Weeknight dinners', 'Quick meals under 30 minutes.', 'mei', 8, [
    ['One-pan lemon chicken', 'Chicken thighs, lemon, garlic and potatoes. 25 minutes in the oven.', 'mei', 7, [
      ['emma', 'Made this yesterday, the whole family loved it.', { votes: { mei: 1, carlos: 1 },
        replies: [['mei', 'So glad! Try adding olives next time.', {}]] }],
    ]],
    ['Vegetarian chili', 'Beans, peppers, smoked paprika. Freezes well too.', 'carlos', 2, []],
  ]],
  ['Study Group', 'Study tips for exams', 'Share the study methods that work best for you.', 'emma', 18, [
    ['Pomodoro really works', '25 minutes of focus, 5 minutes break. I get twice as much done.', 'emma', 17, [
      ['lena', 'I do 50/10 instead, 25 minutes feels too short for me.', { votes: { emma: 1, mei: 1 } }],
      ['jordan', 'Turning off my phone helped more than any timer.', { votes: { emma: 1 } }],
    ]],
    ['Flashcards for definitions', 'Spaced repetition apps made memorising definitions much easier.', 'mei', 11, [
      ['spam', 'Get exam answers here, cheap!!!', {}],
    ]],
  ]],
  ['Study Group', 'COMP231 project questions', 'Ask questions about the course project here.', 'jordan', 4, [
    ['How detailed should the release plan be?', 'Do we need task-level estimates or story-level only?', 'jordan', 4, [
      ['emma', 'Story-level for the release plan, tasks come in iteration planning.', { votes: { jordan: 1, lena: 1 } }],
    ]],
  ]],
  ['Music', 'Learning guitar as an adult', 'Started late? Share your progress and tips.', 'priya', 9, [
    ['Three months in', 'I can play six chords and two songs. Barre chords still hurt.', 'priya', 8, [
      ['omar', 'Barre chords took me a year. Keep going!', { votes: { priya: 1 } }],
    ]],
  ]],
];

// Reports on comments, found by their text: [comment text, reporter, reason, details, resolution?]
const REPORTS = [
  ['Buy cheap followers now!!! Visit my profile.', 'lena', 'spam', 'Advertising in the comments.'],
  ['Buy cheap followers now!!! Visit my profile.', 'priya', 'spam', ''],
  ['You are all idiots for buying cheap gear.', 'emma', 'harassment', 'Insulting everyone in the thread.'],
  ['Nobody wants to play with a gold player lol.', 'jordan', 'harassment', ''],
  ['Get exam answers here, cheap!!!', 'mei', 'spam', 'Selling exam answers.', { resolution: 'comment_removed', by: 'mark' }],
  ['Seconding this, finished it in one weekend.', 'trollx', 'other', 'Do not like it.', { resolution: 'dismissed', by: 'alex' }],
];

const daysAgo = (days, extraMinutes = 0) => new Date(Date.now() - days * 86_400_000 + extraMinutes * 60_000);

// Finds a record by `filter` or creates it with `doc` (timestamps are set here so the sample history looks real)
async function ensure(Model, filter, doc, createdAt, counts) {
  const existing = await Model.findOne(filter);
  if (existing) return existing;
  counts[Model.modelName] = (counts[Model.modelName] ?? 0) + 1;
  const created = new Model({ ...filter, ...doc, createdAt, updatedAt: createdAt });
  await created.save({ timestamps: false });
  return created;
}

export async function seedSample({ log = console.log } = {}) {
  const counts = {};
  await seedDemoUsers();
  const passwordHash = await bcrypt.hash(SAMPLE_PASSWORD, 10);

  const users = {};
  for (const [key, p] of Object.entries(PEOPLE)) {
    users[key] = p.name
      ? await ensure(User, { email: p.email }, { name: p.name, role: p.role, passwordHash }, daysAgo(30), counts)
      : await User.findOne({ email: p.email });
  }

  const communities = {};
  for (const c of COMMUNITIES) {
    const community = await ensure(Community, { name: c.name }, { description: c.description, rules: c.rules }, daysAgo(30), counts);
    await Community.updateOne({ _id: community._id }, { $addToSet: { moderators: { $each: c.moderators.map((m) => users[m]._id) } } });
    for (const m of c.members) await ensure(Membership, { user: users[m]._id, community: community._id }, {}, daysAgo(25), counts);
    communities[c.name] = community;
  }

  const commentsByText = new Map();
  async function addComments(list, post, parent, baseDays, step = { n: 0 }) {
    for (const [author, body, opts = {}] of list) {
      step.n += 1;
      const at = daysAgo(baseDays, step.n * 47);
      const comment = await ensure(Comment, { post: post._id, author: users[author]._id, body }, { parent: parent?._id ?? null }, at, counts);
      commentsByText.set(body, comment);
      for (const [voter, value] of Object.entries(opts.votes ?? {})) {
        await ensure(CommentVote, { comment: comment._id, user: users[voter]._id }, { value }, at, counts);
      }
      if (opts.replies) await addComments(opts.replies, post, comment, baseDays, step);
    }
  }

  for (const [communityName, title, content, creator, days, posts] of DISCUSSIONS) {
    const community = communities[communityName];
    const discussion = await ensure(Discussion, { community: community._id, title }, { content, creator: users[creator]._id }, daysAgo(days), counts);
    for (const [postTitle, body, author, postDays, comments] of posts) {
      const post = await ensure(Post, { discussion: discussion._id, title: postTitle }, { body, author: users[author]._id }, daysAgo(postDays), counts);
      await addComments(comments, post, null, Math.max(postDays - 0.5, 0.1));
    }
  }

  for (const [text, reporter, reason, details, resolved] of REPORTS) {
    const comment = commentsByText.get(text);
    const post = await Post.findById(comment.post).select('discussion');
    const discussion = await Discussion.findById(post.discussion).select('community');
    const filter = { comment: comment._id, reporter: users[reporter]._id };
    const doc = { reason, details, community: discussion.community };
    if (resolved) {
      Object.assign(doc, {
        status: 'resolved', resolution: resolved.resolution, resolvedBy: users[resolved.by]._id, resolvedAt: daysAgo(1),
      });
      if (resolved.resolution === 'comment_removed') {
        await Comment.updateOne({ _id: comment._id, status: 'visible' }, { status: 'removed', removedBy: users[resolved.by]._id, removedAt: daysAgo(1) });
      }
    }
    await ensure(Report, filter, doc, daysAgo(2), counts);
  }

  const summary = Object.entries(counts).map(([model, n]) => `${n} ${model}`).join(', ') || 'nothing (all sample data already exists)';
  log(`Sample data added: ${summary}.`);
  return counts;
}
