import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Comment from '../src/models/Comment.js';
import CommentVote from '../src/models/CommentVote.js';
import Post from '../src/models/Post.js';
import User from '../src/models/User.js';
import {
  anonymous, commentsUrl, demoUser, loginAs, makeCommunity, makeDiscussion, resetData, startTestDb, stopTestDb, world,
} from './helpers.js';

// Iteration 2 part 1: U6 comments, replies and votes (plus the U4 post-list check from Iteration 1)
beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(resetData);

describe('U4 Create a post (missing check from Iteration 1)', () => {
  it('AT3: a published post appears in the community post list with its author', async () => {
    const community = await makeCommunity();
    const discussion = await makeDiscussion(community, await demoUser('user'));
    const user = await loginAs('user');
    await user.post(`/api/communities/${community.id}/membership`);
    const created = await user.post('/api/posts').send({ title: 'Hello', body: 'First post', discussionId: discussion.id });
    expect(created.status).toBe(201);

    const list = await user.get('/api/posts').query({ communityId: community.id });
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      id: created.body.id, title: 'Hello', body: 'First post', community: community.id, discussion: discussion.id, commentCount: 0,
    });
    expect(list.body[0].author.name).toBe('Emma User');
    // A post in another community does not show up here
    const other = await makeCommunity({ name: 'Other' });
    expect((await user.get('/api/posts').query({ communityId: other.id })).body).toEqual([]);
  });
});

describe('U6 Participate in comments', () => {
  it('AT1: a member comments on a post, and the comment is shown with its author and time', async () => {
    const { post, emma } = await world();
    const res = await emma.post(commentsUrl(post)).send({ body: '  I love my 85mm  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ body: 'I love my 85mm', parent: null, score: 0, myVote: 0, mine: true, removed: false });
    expect(res.body.author.name).toBe('Emma User');
    expect(res.body.createdAt).toBeTruthy();

    const list = await emma.get(commentsUrl(post));
    expect(list.status).toBe(200);
    expect(list.body.map((c) => c.body)).toEqual(['I love my 85mm']);
    // The post list counts it
    const posts = await emma.get('/api/posts').query({ discussionId: String(post.discussion) });
    expect(posts.body[0].commentCount).toBe(1);
  });

  it('AT2: a reply is linked to the comment it answers, and comments come oldest first', async () => {
    const { post, emma, sam } = await world();
    const first = await sam.post(commentsUrl(post)).send({ body: 'first' });
    const reply = await emma.post(commentsUrl(post)).send({ body: 'reply', parentId: first.body.id });
    expect(reply.status).toBe(201);
    expect(reply.body.parent).toBe(first.body.id);

    const list = await sam.get(commentsUrl(post));
    expect(list.body.map((c) => [c.body, c.parent])).toEqual([['first', null], ['reply', first.body.id]]);
    expect(list.body.map((c) => c.mine)).toEqual([true, false]);
  });

  it('AT3: upvotes and downvotes change the score; one vote per user; 0 takes the vote back', async () => {
    const { post, emma, sam } = await world();
    const { body: comment } = await sam.post(commentsUrl(post)).send({ body: 'vote on me' });
    const voteUrl = `/api/comments/${comment.id}/vote`;

    expect((await emma.put(voteUrl).send({ value: 1 })).body).toMatchObject({ score: 1, myVote: 1 });
    // Voting up again does not add a second vote
    expect((await emma.put(voteUrl).send({ value: 1 })).body).toMatchObject({ score: 1, myVote: 1 });
    expect(await CommentVote.countDocuments()).toBe(1);
    expect((await sam.put(voteUrl).send({ value: 1 })).body).toMatchObject({ score: 2, myVote: 1 });
    // Emma switches to a downvote: 2 - 1 - 1 = 0, still allowed
    expect((await emma.put(voteUrl).send({ value: -1 })).body).toMatchObject({ score: 0, myVote: -1 });
    expect((await emma.put(voteUrl).send({ value: 0 })).body).toMatchObject({ score: 1, myVote: 0 });

    // The saved score and the viewer's own vote come back with the comment list
    const list = await sam.get(commentsUrl(post));
    expect(list.body[0]).toMatchObject({ score: 1, myVote: 1 });
  });

  it('scores start at 0 and never go below 0', async () => {
    const { post, emma, sam } = await world();
    const { body: comment } = await sam.post(commentsUrl(post)).send({ body: 'new comment' });
    expect(comment.score).toBe(0);
    const voteUrl = `/api/comments/${comment.id}/vote`;

    // A downvote at 0 is refused and nothing is saved
    const refused = await emma.put(voteUrl).send({ value: -1 });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/cannot go below 0/);
    expect(await CommentVote.countDocuments()).toBe(0);

    // At 1, one downvote brings it to 0, a second one is refused
    await sam.put(voteUrl).send({ value: 1 });
    const outsider = await loginAs('moderator');
    expect((await emma.put(voteUrl).send({ value: -1 })).body).toMatchObject({ score: 0, myVote: -1 });
    expect((await outsider.put(voteUrl).send({ value: -1 })).status).toBe(409);
    expect(await CommentVote.countDocuments({ value: -1 })).toBe(1);

    // Sam takes back the upvote: one downvote is left, but the score shown stays at 0
    expect((await sam.put(voteUrl).send({ value: 0 })).body).toMatchObject({ score: 0, myVote: 0 });
    expect((await emma.get(commentsUrl(post))).body[0].score).toBe(0);
  });

  it('rejects an empty comment, a too-long comment, a bad vote value, and a reply to another post', async () => {
    const { discussion, post, emma, emmaDoc } = await world();
    const empty = await emma.post(commentsUrl(post)).send({ body: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.fields).toHaveProperty('body');
    expect((await emma.post(commentsUrl(post)).send({ body: 'x'.repeat(2001) })).status).toBe(400);

    const { body: comment } = await emma.post(commentsUrl(post)).send({ body: 'ok' });
    expect((await emma.put(`/api/comments/${comment.id}/vote`).send({ value: 5 })).status).toBe(400);
    expect((await emma.put(`/api/comments/${comment.id}/vote`).send({ value: '1' })).status).toBe(400);

    const otherPost = await Post.create({ title: 'Other', body: 'x', author: emmaDoc._id, discussion: discussion._id });
    expect((await emma.post(commentsUrl(otherPost)).send({ body: 'r', parentId: comment.id })).status).toBe(400);
    expect(await Comment.countDocuments()).toBe(1);
  });

  it('every logged-in account can comment and vote without joining; anonymous visitors get 401, unknown posts 404', async () => {
    const { post, sam } = await world();
    const { body: comment } = await sam.post(commentsUrl(post)).send({ body: 'hi' });
    // Not a member of the community, and not the user role
    const outsider = await loginAs('moderator');

    const created = await outsider.post(commentsUrl(post)).send({ body: 'hello from outside' });
    expect(created.status).toBe(201);
    expect(created.body.author.name).toBe('Mark Moderator');
    expect((await outsider.put(`/api/comments/${comment.id}/vote`).send({ value: 1 })).body).toMatchObject({ score: 1, myVote: 1 });
    expect((await outsider.post(commentsUrl(post)).send({ body: 'a reply', parentId: comment.id })).status).toBe(201);
    expect((await outsider.get(commentsUrl(post))).body).toHaveLength(3);

    expect((await anonymous().get(commentsUrl(post))).status).toBe(401);
    expect((await anonymous().post(commentsUrl(post)).send({ body: 'hi' })).status).toBe(401);
    expect((await sam.get('/api/posts/64b7f0c2a1b2c3d4e5f60718/comments')).status).toBe(404);
    expect((await sam.get('/api/posts/not-an-id/comments')).status).toBe(400);
  });

  it('the author always comes from the session', async () => {
    const { post, sam, emmaDoc } = await world();
    const res = await sam.post(commentsUrl(post)).send({ body: 'hi', author: emmaDoc.id });
    expect(res.body.author.name).toBe('Sam Member');
  });
});

describe('U6 comment visibility and access regressions', () => {
  it('counts visible replies only on their own post', async () => {
    const { post, emma, emmaDoc, discussion } = await world();
    const parent = await Comment.create({ post: post.id, author: emmaDoc.id, body: 'Parent' });
    await Comment.create({ post: post.id, author: emmaDoc.id, body: 'Reply', parent: parent.id });
    await Comment.updateOne({ _id: parent.id }, { status: 'removed' });
    const other = await Post.create({ title: 'Other', body: 'Body', author: emmaDoc.id, discussion: discussion.id });
    const list = await emma.get('/api/posts').query({ discussionId: discussion.id });

    expect(list.status).toBe(200);
    expect(list.body.find((item) => item.id === post.id).commentCount).toBe(1);
    expect(list.body.find((item) => item.id === other.id).commentCount).toBe(0);
  });

  it('redacts a removed comment and rejects new replies and votes on it', async () => {
    const { post, emma, emmaDoc } = await world();
    const comment = await Comment.create({ post: post.id, author: emmaDoc.id, body: 'Removed body', status: 'removed' });

    const list = await emma.get(commentsUrl(post));
    expect(list.body[0]).toMatchObject({ id: comment.id, body: '', author: null, removed: true });
    expect((await emma.post(commentsUrl(post)).send({ body: 'Reply', parentId: comment.id })).status).toBe(400);
    expect((await emma.put(`/api/comments/${comment.id}/vote`).send({ value: 1 })).status).toBe(409);
    expect(await CommentVote.countDocuments()).toBe(0);
  });

  it('rejects guest votes without changing the score', async () => {
    const { post, emma, emmaDoc } = await world();
    const comment = await Comment.create({ post: post.id, author: emmaDoc.id, body: 'Comment' });

    expect((await anonymous().put(`/api/comments/${comment.id}/vote`).send({ value: 1 })).status).toBe(401);
    const list = await emma.get(commentsUrl(post));
    expect(list.body[0]).toMatchObject({ id: comment.id, score: 0, myVote: 0 });
  });
});
