import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Comment from '../src/models/Comment.js';
import CommentVote from '../src/models/CommentVote.js';
import Community from '../src/models/Community.js';
import Discussion from '../src/models/Discussion.js';
import Membership from '../src/models/Membership.js';
import Post from '../src/models/Post.js';
import Report from '../src/models/Report.js';
import { anonymous, demoUser, loginAs, makeCommunity, makeDiscussion, resetData, startTestDb, stopTestDb } from './helpers.js';

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(resetData);

describe('A1 Manage communities (administrator)', () => {
  it('AT1: a newly created community appears in the community list', async () => {
    const admin = await loginAs('admin');
    const created = await admin.post('/api/admin/communities').send({ name: 'Gardening', description: 'Plants', rules: 'Be kind' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'Gardening', description: 'Plants', rules: 'Be kind' });

    const list = await admin.get('/api/admin/communities');
    expect(list.body.map((c) => c.name)).toContain('Gardening');

    // ...and members of the platform can see it too
    const member = await loginAs('user');
    expect((await member.get('/api/communities')).body.map((c) => c.name)).toContain('Gardening');
  });

  it('a community needs a name, and names are unique', async () => {
    const admin = await loginAs('admin');
    expect((await admin.post('/api/admin/communities').send({ name: '   ' })).status).toBe(400);
    await admin.post('/api/admin/communities').send({ name: 'Gardening' });
    expect((await admin.post('/api/admin/communities').send({ name: 'Gardening' })).status).toBe(409);
  });

  it('AT2: deleting a community removes it from the active list', async () => {
    const admin = await loginAs('admin');
    const community = await makeCommunity({ name: 'Temporary' });
    expect((await admin.delete(`/api/admin/communities/${community.id}`)).status).toBe(204);
    expect((await admin.get('/api/admin/communities')).body.map((c) => c.name)).not.toContain('Temporary');
  });

  it('deleting a community also deletes its members, discussions, posts, comments, votes and reports', async () => {
    const admin = await loginAs('admin');
    const user = await demoUser('user');
    const doomed = await makeCommunity({ name: 'Doomed' });
    const survivor = await makeCommunity({ name: 'Survivor' });

    const seed = async (community) => {
      await Membership.create({ user: user._id, community: community._id });
      const discussion = await makeDiscussion(community, user);
      const post = await Post.create({ title: 'p', body: 'b', author: user._id, discussion: discussion._id });
      const comment = await Comment.create({ body: 'c', author: user._id, post: post._id });
      await CommentVote.create({ comment: comment._id, user: user._id, value: 1 });
      await Report.create({ comment: comment._id, reporter: user._id, reason: 'spam', community: community._id });
    };
    await seed(doomed);
    await seed(survivor);

    expect((await admin.delete(`/api/admin/communities/${doomed.id}`)).status).toBe(204);

    expect(await Community.exists({ _id: doomed._id })).toBeNull();
    const models = [Membership, Discussion, Post, Comment, CommentVote, Report];
    const counts = await Promise.all(models.map((m) => m.countDocuments()));
    expect(counts).toEqual([1, 1, 1, 1, 1, 1]); // only the surviving community's data is left
    expect(await Community.exists({ _id: survivor._id })).not.toBeNull();
  });

  it('deleting an unknown community returns 404 and a malformed id returns 400', async () => {
    const admin = await loginAs('admin');
    expect((await admin.delete('/api/admin/communities/64b7f0c2a1b2c3d4e5f60718')).status).toBe(404);
    expect((await admin.delete('/api/admin/communities/not-an-id')).status).toBe(400);
  });

  it('AT3: assigning a moderator updates the community moderator list', async () => {
    const admin = await loginAs('admin');
    const community = await makeCommunity();
    const moderator = await demoUser('moderator');

    const candidates = await admin.get('/api/admin/moderator-candidates');
    expect(candidates.body.map((u) => u.id)).toContain(moderator.id);

    const res = await admin.put(`/api/admin/communities/${community.id}/moderators/${moderator.id}`);
    expect(res.status).toBe(200);
    expect(res.body.moderators.map((m) => m.id)).toContain(moderator.id);
  });

  it('only users with the moderator role can be assigned as moderators', async () => {
    const admin = await loginAs('admin');
    const community = await makeCommunity();
    const regular = await demoUser('user');
    const res = await admin.put(`/api/admin/communities/${community.id}/moderators/${regular.id}`);
    expect(res.status).toBe(400);
  });

  it('non-administrators are refused (403) and anonymous visitors get 401', async () => {
    const user = await loginAs('user');
    const moderator = await loginAs('moderator');
    expect((await user.post('/api/admin/communities').send({ name: 'Sneaky' })).status).toBe(403);
    expect((await moderator.get('/api/admin/communities')).status).toBe(403);
    expect((await anonymous().get('/api/admin/communities')).status).toBe(401);
  });
});
