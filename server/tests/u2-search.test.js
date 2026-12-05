import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Post from '../src/models/Post.js';
import {
  anonymous, demoUser, loginAs, makeCommunity, makeDiscussion, resetData, startTestDb, stopTestDb,
} from './helpers.js';

// Iteration 2 part 3: U2 search previous posts
beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(resetData);

describe('U2 Search previous posts', () => {
  async function searchWorld() {
    const community = await makeCommunity({ name: 'Photography' });
    const other = await makeCommunity({ name: 'Gaming' });
    const creator = await demoUser('user');
    const d1 = await makeDiscussion(community, creator);
    const d2 = await makeDiscussion(other, creator);
    const make = (discussion, title, body, createdAt) =>
      Post.create({ title, body, author: creator._id, discussion: discussion._id, createdAt });
    await make(d1, 'Best lens for portraits?', 'Looking for advice', new Date('2026-01-01'));
    await make(d1, 'Cheap tripods', 'Which LENS cap fits?', new Date('2026-01-02'));
    await make(d1, 'Sunset shots', 'Golden hour', new Date('2026-01-03'));
    await make(d2, 'Lens flare in games', 'Off topic here', new Date('2026-01-04'));
    return { community, other, user: await loginAs('user') };
  }
  const search = (agent, params) => agent.get('/api/posts/search').query(params);

  it('AT1: matching titles and content in the selected community are returned, newest first, ignoring case', async () => {
    const { community, user } = await searchWorld();
    const res = await search(user, { communityId: community.id, q: 'lens' });
    expect(res.status).toBe(200);
    expect(res.body.map((p) => p.title)).toEqual(['Cheap tripods', 'Best lens for portraits?']);
    expect(res.body.every((p) => p.community === community.id)).toBe(true);
  });

  it('AT2: no matches returns an empty list', async () => {
    const { community, user } = await searchWorld();
    const res = await search(user, { communityId: community.id, q: 'xyzabc' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('AT3: empty input and a missing community are rejected', async () => {
    const { community, user } = await searchWorld();
    const empty = await search(user, { communityId: community.id, q: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.fields).toHaveProperty('q');
    expect((await search(user, { q: 'lens' })).status).toBe(400);
    expect((await search(user, { communityId: community.id, q: 'x'.repeat(101) })).status).toBe(400);
    expect((await search(user, { communityId: '64b7f0c2a1b2c3d4e5f60718', q: 'lens' })).status).toBe(404);
    expect((await anonymous().get('/api/posts/search').query({ communityId: community.id, q: 'lens' })).status).toBe(401);
  });

  it('special characters are searched as plain text', async () => {
    const { community, user } = await searchWorld();
    expect((await search(user, { communityId: community.id, q: '.*' })).body).toEqual([]);
    expect((await search(user, { communityId: community.id, q: 'lens?' })).body).toEqual([]);
    expect((await search(user, { communityId: community.id, q: 'portraits?' })).body.map((p) => p.title))
      .toEqual(['Best lens for portraits?']);
  });
});
