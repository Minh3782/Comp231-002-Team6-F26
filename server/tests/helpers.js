import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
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

export const PASSWORD = 'Password123!';
export const DEMO = {
  user: 'user@demo.com',
  moderator: 'moderator@demo.com',
  admin: 'admin@demo.com',
};

let memoryServer;

/**
 * Connects to a throw-away database.
 * - Default: an in-memory MongoDB (nothing is installed, nothing is shared).
 * - TEST_MONGO_URI: use your own database instead. Its name MUST contain "test",
 *   so the tests can never wipe the team's real data by accident.
 */
export async function startTestDb() {
  let uri = process.env.TEST_MONGO_URI;
  if (uri) {
    const dbName = new URL(uri).pathname.replace('/', '');
    if (!/test/i.test(dbName)) {
      throw new Error(`TEST_MONGO_URI database "${dbName}" must contain "test" (e.g. community_discussion_test).`);
    }
  } else {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('community_discussion_test');
  }
  await mongoose.connect(uri);
  await Promise.all(MODELS.map((m) => m.init()));
  await resetData();
  await seedDemoUsers();
}

export async function stopTestDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await memoryServer?.stop();
}

const MODELS = [User, Community, Discussion, Membership, Post, Comment, CommentVote, Report];
const DEMO_EMAILS = Object.values(DEMO);

// Clears everything except the demo accounts, so every test starts from the same state
export async function resetData() {
  await Promise.all(MODELS.filter((m) => m !== User).map((m) => m.deleteMany({})));
  await User.deleteMany({ email: { $nin: DEMO_EMAILS } });
  await User.updateMany({}, { banned: false, bannedAt: null, bannedBy: null, failedLoginAttempts: 0, lockUntil: null });
  // Some tests remove a demo account's role, so put each one back
  await Promise.all(Object.entries(DEMO).map(([role, email]) => User.updateOne({ email }, { role })));
}

// An extra account (password PASSWORD), for tests that need a second member or someone to ban
export async function makeUser(name, email, role = 'user') {
  return User.create({ name, email, role, passwordHash: await bcrypt.hash(PASSWORD, 4) });
}

export async function loginWith(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Login as ${email} failed with ${res.status}`);
  return agent;
}

// A supertest agent keeps the session cookie, like a browser tab
export async function loginAs(role) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: DEMO[role], password: PASSWORD });
  if (res.status !== 200) throw new Error(`Login as ${role} failed with ${res.status}`);
  return agent;
}

export const anonymous = () => request(app);

export const demoUser = (role) => User.findOne({ email: DEMO[role] });

export const makeCommunity = (overrides = {}) =>
  Community.create({ name: 'Coding Enthusiasts', description: 'A place to discuss code', rules: 'No spamming', ...overrides });

export const makeDiscussion = async (community, creator, overrides = {}) =>
  Discussion.create({ title: 'Intro thread', content: 'Say hello', community: community._id, creator: creator._id, ...overrides });

// A community with one discussion and one post. Emma (user@demo.com) and Sam are members.
export async function world() {
  const community = await makeCommunity();
  const emmaDoc = await demoUser('user');
  const samDoc = await makeUser('Sam Member', 'sam@test.com');
  const discussion = await makeDiscussion(community, emmaDoc);
  const post = await Post.create({ title: 'Best lens?', body: '50mm or 85mm', author: emmaDoc._id, discussion: discussion._id });
  const emma = await loginAs('user');
  const sam = await loginWith('sam@test.com');
  await emma.post(`/api/communities/${community.id}/membership`);
  await sam.post(`/api/communities/${community.id}/membership`);
  return { community, discussion, post, emma, sam, emmaDoc, samDoc };
}

export const commentsUrl = (post) => `/api/posts/${post.id}/comments`;
