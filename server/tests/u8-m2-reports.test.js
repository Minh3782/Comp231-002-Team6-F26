import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Comment from '../src/models/Comment.js';
import Report from '../src/models/Report.js';
import User from '../src/models/User.js';
import {
  anonymous, commentsUrl, demoUser, loginAs, loginWith, makeCommunity, makeUser, resetData, startTestDb, stopTestDb, world,
} from './helpers.js';

// Iteration 2 part 2: U8 report a comment, M2 resolve a report, bans and role removal
beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(resetData);

describe('U8 Report a comment', () => {
  async function withComment() {
    const w = await world();
    const { body: comment } = await w.sam.post(commentsUrl(w.post)).send({ body: 'Buy cheap followers now!!!' });
    return { ...w, comment, reportUrl: `/api/comments/${comment.id}/reports` };
  }

  it('AT1: reporting another user\'s comment with a reason saves the comment, reporter, reason and status', async () => {
    const { community, comment, reportUrl, emma, emmaDoc } = await withComment();
    const res = await emma.post(reportUrl).send({ reason: 'spam', details: 'Advertising' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ comment: comment.id, reason: 'spam', status: 'open' });

    const saved = await Report.findById(res.body.id).lean();
    expect(String(saved.comment)).toBe(comment.id);
    expect(String(saved.reporter)).toBe(emmaDoc.id);
    expect(String(saved.community)).toBe(community.id);
    expect(saved).toMatchObject({ reason: 'spam', details: 'Advertising', status: 'open', resolution: null });
  });

  it('AT2: a report without a reason (or with an unknown reason) is not submitted', async () => {
    const { reportUrl, emma } = await withComment();
    const missing = await emma.post(reportUrl).send({});
    expect(missing.status).toBe(400);
    expect(missing.body.fields).toHaveProperty('reason');
    expect((await emma.post(reportUrl).send({ reason: 'boring' })).status).toBe(400);
    expect(await Report.countDocuments()).toBe(0);
  });

  it('rejects an unknown comment (404), the author\'s own comment (400) and a repeat report (409)', async () => {
    const { reportUrl, emma, sam } = await withComment();
    expect((await emma.post('/api/comments/64b7f0c2a1b2c3d4e5f60718/reports').send({ reason: 'spam' })).status).toBe(404);
    expect((await sam.post(reportUrl).send({ reason: 'spam' })).status).toBe(400);
    expect((await emma.post(reportUrl).send({ reason: 'spam' })).status).toBe(201);
    expect((await emma.post(reportUrl).send({ reason: 'harassment' })).status).toBe(409);
    expect((await anonymous().post(reportUrl).send({ reason: 'spam' })).status).toBe(401);
    expect(await Report.countDocuments()).toBe(1);
  });
});

describe('M2 Resolve a content report', () => {
  // Sam posts a comment, Emma reports it, Mark Moderator moderates the community
  async function reported({ assignModerator = true } = {}) {
    const w = await world();
    const { body: comment } = await w.sam.post(commentsUrl(w.post)).send({ body: 'You are all idiots' });
    const { body: report } = await w.emma.post(`/api/comments/${comment.id}/reports`).send({ reason: 'harassment' });
    const modDoc = await demoUser('moderator');
    if (assignModerator) {
      w.community.moderators.push(modDoc._id);
      await w.community.save();
    }
    const mod = await loginAs('moderator');
    return { ...w, comment, report, mod, modDoc, resolveUrl: `/api/moderator/reports/${report.id}/resolve` };
  }

  it('AT1: the moderator\'s queue shows the reported comment, its author, the reporter and the reason', async () => {
    const { mod, report, comment, community, post } = await reported();
    const queue = await mod.get('/api/moderator/reports');
    expect(queue.status).toBe(200);
    expect(queue.body).toHaveLength(1);
    expect(queue.body[0]).toMatchObject({
      id: report.id,
      reason: 'harassment',
      status: 'open',
      reporter: { name: 'Emma User' },
      community: { id: community.id },
      post: { id: post.id, title: 'Best lens?' },
      comment: { id: comment.id, body: 'You are all idiots', removed: false, author: { name: 'Sam Member', banned: false } },
    });
    expect((await mod.get(`/api/moderator/reports/${report.id}`)).body.id).toBe(report.id);
  });

  it('AT2: dismissing keeps the comment and records the decision', async () => {
    const { mod, resolveUrl, comment, modDoc, emma, post } = await reported();
    const res = await mod.post(resolveUrl).send({ action: 'dismiss' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'resolved', resolution: 'dismissed', resolvedBy: { id: modDoc.id } });
    expect((await Comment.findById(comment.id)).status).toBe('visible');
    expect((await emma.get(commentsUrl(post))).body[0].body).toBe('You are all idiots');
    // Resolved reports leave the open queue and show in the resolved list
    expect((await mod.get('/api/moderator/reports')).body).toEqual([]);
    expect((await mod.get('/api/moderator/reports').query({ status: 'resolved' })).body).toHaveLength(1);
  });

  it('AT3: removing the comment hides its text in the discussion and settles every open report on it', async () => {
    const { mod, resolveUrl, comment, post, emma, community } = await reported();
    // A second member reports the same comment
    await makeUser('Third Member', 'third@test.com');
    const third = await loginWith('third@test.com');
    await third.post(`/api/communities/${community.id}/membership`);
    await third.post(`/api/comments/${comment.id}/reports`).send({ reason: 'other' });

    const res = await mod.post(resolveUrl).send({ action: 'remove_comment' });
    expect(res.body).toMatchObject({ resolution: 'comment_removed', comment: { removed: true } });
    expect(await Report.countDocuments({ status: 'open' })).toBe(0);

    const list = await emma.get(commentsUrl(post));
    expect(list.body[0]).toMatchObject({ removed: true, body: '', author: null });
    expect((await emma.get('/api/posts').query({ discussionId: String(post.discussion) })).body[0].commentCount).toBe(0);
    // Removed comments cannot be voted on, replied to or reported again
    expect((await emma.put(`/api/comments/${comment.id}/vote`).send({ value: 1 })).status).toBe(409);
    expect((await emma.post(commentsUrl(post)).send({ body: 'r', parentId: comment.id })).status).toBe(400);
    expect((await emma.post(`/api/comments/${comment.id}/reports`).send({ reason: 'spam' })).status).toBe(409);
  });

  it('AT4: banning the user removes the comment, blocks the account at once and blocks future logins', async () => {
    const { mod, resolveUrl, sam, samDoc, comment } = await reported();
    const res = await mod.post(resolveUrl).send({ action: 'ban_user' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ resolution: 'user_banned', comment: { removed: true, author: { banned: true } } });
    expect((await User.findById(samDoc.id)).banned).toBe(true);
    expect((await Comment.findById(comment.id)).status).toBe('removed');

    // The open session stops working
    const blocked = await sam.get('/api/communities');
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toMatch(/banned/i);
    // and the account can no longer log in (checked after a correct password)
    const login = await anonymous().post('/api/auth/login').send({ email: 'sam@test.com', password: 'Password123!' });
    expect(login.status).toBe(403);
    const wrong = await anonymous().post('/api/auth/login').send({ email: 'sam@test.com', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
  });

  it('a report can be resolved only once; an unknown action is rejected', async () => {
    const { mod, resolveUrl } = await reported();
    expect((await mod.post(resolveUrl).send({ action: 'delete_everything' })).status).toBe(400);
    expect((await mod.post(resolveUrl).send({ action: 'dismiss' })).status).toBe(200);
    expect((await mod.post(resolveUrl).send({ action: 'remove_comment' })).status).toBe(409);
  });

  it('moderators and administrators cannot be banned from a report', async () => {
    const w = await world();
    const modDoc = await demoUser('moderator');
    w.community.moderators.push(modDoc._id);
    await w.community.save();
    const mod = await loginAs('moderator');
    await mod.post(`/api/communities/${w.community.id}/membership`);
    const { body: comment } = await mod.post(commentsUrl(w.post)).send({ body: 'moderator note' });
    const { body: report } = await w.emma.post(`/api/comments/${comment.id}/reports`).send({ reason: 'other' });
    const admin = await loginAs('admin');
    const res = await admin.post(`/api/moderator/reports/${report.id}/resolve`).send({ action: 'ban_user' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Remove their role first/);
    expect((await Report.findById(report.id)).status).toBe('open');

    // Remove the moderator role first; then the ban goes through
    const removed = await admin.delete(`/api/moderator/users/${modDoc.id}/role`);
    expect(removed.status).toBe(200);
    expect(removed.body).toMatchObject({ id: modDoc.id, role: 'user' });
    const banned = await admin.post(`/api/moderator/reports/${report.id}/resolve`).send({ action: 'ban_user' });
    expect(banned.status).toBe(200);
    expect((await User.findById(modDoc.id)).banned).toBe(true);
  });

  it('blocks access for users (403), anonymous visitors (401) and moderators of other communities (403)', async () => {
    const { report, resolveUrl, emma } = await reported({ assignModerator: false });
    const mod = await loginAs('moderator');
    expect((await mod.get('/api/moderator/reports')).body).toEqual([]);
    expect((await mod.get(`/api/moderator/reports/${report.id}`)).status).toBe(403);
    expect((await mod.post(resolveUrl).send({ action: 'dismiss' })).status).toBe(403);
    expect((await emma.get('/api/moderator/reports')).status).toBe(403);
    expect((await emma.post(resolveUrl).send({ action: 'dismiss' })).status).toBe(403);
    expect((await anonymous().get('/api/moderator/reports')).status).toBe(401);

    // Administrators see every community
    const admin = await loginAs('admin');
    expect((await admin.get('/api/moderator/reports')).body).toHaveLength(1);
    expect((await Report.findById(report.id)).status).toBe('open');
  });
});

describe('Moderators and administrators remove each other\'s roles', () => {
  const roleUrl = (user) => `/api/moderator/users/${user.id}/role`;

  it('an administrator removes a moderator role: the account becomes a user, leaves every community it moderated, and loses access at once', async () => {
    const modDoc = await demoUser('moderator');
    const community = await makeCommunity({ moderators: [modDoc._id] });
    const mod = await loginAs('moderator');
    expect((await mod.get('/api/moderator/reports')).status).toBe(200);

    const admin = await loginAs('admin');
    const res = await admin.delete(roleUrl(modDoc));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: 'user', message: 'Mark Moderator is no longer a moderator.' });
    expect((await User.findById(modDoc.id)).role).toBe('user');
    expect((await community.constructor.findById(community.id)).moderators).toEqual([]);
    // The open session follows the new role on its next request
    expect((await mod.get('/api/moderator/reports')).status).toBe(403);
  });

  it('a moderator removes an administrator role when another administrator remains', async () => {
    await makeUser('Second Admin', 'admin2@test.com', 'admin');
    const adminDoc = await demoUser('admin');
    const mod = await loginAs('moderator');
    const res = await mod.delete(roleUrl(adminDoc));
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Alice Admin is no longer an administrator.');
    expect((await User.findById(adminDoc.id)).role).toBe('user');
  });

  it('a moderator removes another moderator role', async () => {
    const other = await makeUser('Other Mod', 'mod2@test.com', 'moderator');
    const mod = await loginAs('moderator');
    expect((await mod.delete(roleUrl(other))).status).toBe(200);
    expect((await User.findById(other.id)).role).toBe('user');
  });

  it('the last administrator keeps the role (409), and nobody can remove their own role (400)', async () => {
    const adminDoc = await demoUser('admin');
    const mod = await loginAs('moderator');
    expect((await mod.delete(roleUrl(adminDoc))).status).toBe(409);
    expect((await User.findById(adminDoc.id)).role).toBe('admin');

    const admin = await loginAs('admin');
    expect((await admin.delete(roleUrl(adminDoc))).status).toBe(400);
    expect((await mod.delete(roleUrl(await demoUser('moderator')))).status).toBe(400);
  });

  it('regular users cannot remove roles (403), and a user account has no role to remove (400)', async () => {
    const user = await loginAs('user');
    expect((await user.delete(roleUrl(await demoUser('moderator')))).status).toBe(403);
    expect((await anonymous().delete(roleUrl(await demoUser('moderator')))).status).toBe(401);

    const admin = await loginAs('admin');
    expect((await admin.delete(roleUrl(await demoUser('user')))).status).toBe(400);
    expect((await admin.delete('/api/moderator/users/64b7f0c2a1b2c3d4e5f60718/role')).status).toBe(404);
    expect((await admin.delete('/api/moderator/users/not-an-id/role')).status).toBe(400);
  });
});
