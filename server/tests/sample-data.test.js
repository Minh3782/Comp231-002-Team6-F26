import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedSample } from '../scripts/sampleData.js';
import Comment from '../src/models/Comment.js';
import CommentVote from '../src/models/CommentVote.js';
import Community from '../src/models/Community.js';
import Discussion from '../src/models/Discussion.js';
import Membership from '../src/models/Membership.js';
import Post from '../src/models/Post.js';
import Report from '../src/models/Report.js';
import User from '../src/models/User.js';
import { loginAs, loginWith, resetData, startTestDb, stopTestDb } from './helpers.js';

beforeAll(async () => {
  await startTestDb();
  await resetData();
  await seedSample({ log: () => {} });
});
afterAll(stopTestDb);

describe('Sample data (npm run seed:sample)', () => {
  it('creates communities, people, discussions, posts, comments, votes and reports', async () => {
    expect(await Community.countDocuments()).toBe(5);
    expect(await User.countDocuments()).toBe(13);
    expect(await Discussion.countDocuments()).toBeGreaterThanOrEqual(8);
    expect(await Post.countDocuments()).toBeGreaterThanOrEqual(12);
    expect(await Comment.countDocuments({ parent: { $ne: null } })).toBeGreaterThanOrEqual(3);
    expect(await CommentVote.countDocuments()).toBeGreaterThanOrEqual(20);
    expect(await Report.countDocuments({ status: 'open' })).toBe(4);
    expect(await Report.countDocuments({ status: 'resolved' })).toBe(2);
  });

  it('is safe to run again: nothing is added the second time', async () => {
    const counts = await seedSample({ log: () => {} });
    expect(counts).toEqual({});
    expect(await Community.countDocuments()).toBe(5);
  });

  it('follows the app rules: post authors are members, scores never go below 0, reports match their comment', async () => {
    for (const post of await Post.find().populate('discussion')) {
      expect(await Membership.exists({ user: post.author, community: post.discussion.community })).toBeTruthy();
    }
    const scores = await CommentVote.aggregate([{ $group: { _id: '$comment', score: { $sum: '$value' } } }]);
    expect(scores.every((s) => s.score >= 0)).toBe(true);
    for (const reply of await Comment.find({ parent: { $ne: null } })) {
      expect((await Comment.findById(reply.parent)).post.equals(reply.post)).toBe(true);
    }
    for (const report of await Report.find()) {
      const comment = await Comment.findById(report.comment);
      const post = await Post.findById(comment.post);
      const discussion = await Discussion.findById(post.discussion);
      expect(discussion.community.equals(report.community)).toBe(true);
      expect(comment.author.equals(report.reporter)).toBe(false);
    }
    const removed = await Report.findOne({ resolution: 'comment_removed' });
    expect((await Comment.findById(removed.comment)).status).toBe('removed');
  });

  it('shows up through the API: moderator queues, comment threads and logins', async () => {
    const mark = await loginAs('moderator'); // moderates Photography and Study Group
    const markQueue = (await mark.get('/api/moderator/reports')).body;
    expect(markQueue.map((r) => r.community.name).sort()).toEqual(['Photography', 'Photography', 'Photography']);
    expect((await mark.get('/api/moderator/reports').query({ status: 'resolved' })).body).toHaveLength(1);
    const admin = await loginAs('admin');
    expect((await admin.get('/api/moderator/reports')).body).toHaveLength(4);

    const alex = await loginWith('alex.mod@sample.com');
    expect((await alex.get('/api/moderator/reports')).body.map((r) => r.comment.body))
      .toEqual(['Nobody wants to play with a gold player lol.']);

    const emma = await loginAs('user');
    const photography = await Community.findOne({ name: 'Photography' });
    const posts = (await emma.get('/api/posts').query({ communityId: photography.id })).body;
    const portraits = posts.find((p) => p.title === 'Best lens for portraits?');
    expect(portraits.commentCount).toBe(5);
    const comments = (await emma.get(`/api/posts/${portraits.id}/comments`)).body;
    expect(comments.find((c) => c.body.startsWith('I love my 85mm'))).toMatchObject({ score: 3, myVote: 1 });
    expect((await emma.get('/api/posts/search').query({ communityId: photography.id, q: 'lens' })).body.length).toBeGreaterThanOrEqual(2);
  });
});
