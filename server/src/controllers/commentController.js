import mongoose from 'mongoose';
import Comment from '../models/Comment.js';
import CommentVote from '../models/CommentVote.js';
import Discussion from '../models/Discussion.js';
import Post from '../models/Post.js';
import Report, { REPORT_REASONS } from '../models/Report.js';
import { httpError } from '../utils/httpError.js';

export const COMMENT_MAX = 2000;
export const REPORT_DETAILS_MAX = 500;

const isId = (value) => typeof value === 'string' && mongoose.isObjectIdOrHexString(value);
const text = (value) => (typeof value === 'string' ? value.trim() : '');

// Finds the post a comment belongs to, together with its community (post -> discussion -> community)
async function findPostWithCommunity(postId) {
  if (!isId(postId)) throw httpError(400, 'Invalid post ID.');
  const post = await Post.findById(postId).select('discussion');
  if (!post) throw httpError(404, 'Post not found.');
  const discussion = await Discussion.findById(post.discussion).select('community');
  if (!discussion) throw httpError(404, 'Post discussion not found.');
  return { post, community: discussion.community };
}

export async function findCommentWithCommunity(commentId) {
  if (!isId(commentId)) throw httpError(400, 'Invalid comment ID.');
  const comment = await Comment.findById(commentId);
  if (!comment) throw httpError(404, 'Comment not found.');
  const { community } = await findPostWithCommunity(String(comment.post));
  return { comment, community };
}

// Score (upvotes minus downvotes) and the current user's own vote for each comment
async function voteTotals(commentIds, userId) {
  const [scores, mine] = await Promise.all([
    CommentVote.aggregate([
      { $match: { comment: { $in: commentIds } } },
      { $group: { _id: '$comment', score: { $sum: '$value' } } },
    ]),
    CommentVote.find({ comment: { $in: commentIds }, user: userId }).select('comment value').lean(),
  ]);
  return {
    score: new Map(scores.map((s) => [String(s._id), s.score])),
    mine: new Map(mine.map((v) => [String(v.comment), v.value])),
  };
}

// Only these fields reach the browser. A removed comment keeps its place in the thread but hides its text and author.
function commentView(comment, votes, userId) {
  const removed = comment.status === 'removed';
  const id = String(comment._id);
  const authorId = comment.author?._id ? String(comment.author._id) : null;
  return {
    id,
    post: String(comment.post),
    parent: comment.parent ? String(comment.parent) : null,
    body: removed ? '' : comment.body,
    removed,
    author: removed || !comment.author ? null : { id: authorId, name: comment.author.name },
    mine: !removed && authorId === String(userId),
    score: Math.max(0, votes.score.get(id) ?? 0),
    myVote: votes.mine.get(id) ?? 0,
    createdAt: comment.createdAt,
  };
}

// GET /api/posts/:postId/comments -> every comment and reply on a post, oldest first (story U5/U6)
export async function listComments(req, res) {
  const { post } = await findPostWithCommunity(req.params.postId);
  const comments = await Comment.find({ post: post._id })
    .sort({ createdAt: 1, _id: 1 })
    .populate('author', 'name')
    .lean();
  const votes = await voteTotals(comments.map((c) => c._id), req.user._id);
  res.json(comments.map((c) => commentView(c, votes, req.user._id)));
}

// POST /api/posts/:postId/comments { body, parentId? } -> 201 comment (story U6)
export async function createComment(req, res) {
  const body = text(req.body?.body);
  const { parentId } = req.body ?? {};

  const fields = {};
  if (!body) fields.body = 'Write a comment first.';
  else if (body.length > COMMENT_MAX) fields.body = `Comments must be ${COMMENT_MAX} characters or fewer.`;
  if (parentId !== undefined && parentId !== null && !isId(parentId)) fields.parentId = 'Invalid comment ID.';
  if (Object.keys(fields).length) throw httpError(400, Object.values(fields)[0], { fields });

  // Every logged-in account can comment; joining the community is not required (banned accounts are stopped by requireAuth)
  const { post } = await findPostWithCommunity(req.params.postId);

  if (parentId) {
    const parent = await Comment.findById(parentId).select('post status');
    if (!parent || !parent.post.equals(post._id)) throw httpError(400, 'The comment you are replying to is not on this post.');
    if (parent.status === 'removed') throw httpError(400, 'You cannot reply to a removed comment.');
  }

  // The author always comes from the session, never from the request body
  const comment = await Comment.create({ body, author: req.user._id, post: post._id, parent: parentId || null });
  await comment.populate('author', 'name');
  const votes = { score: new Map(), mine: new Map() };
  res.status(201).json(commentView(comment.toObject(), votes, req.user._id));
}

// PUT /api/comments/:commentId/vote { value: 1 | -1 | 0 } -> { id, score, myVote } (story U6)
// Voting again with the same value keeps one vote; 0 takes the vote back.
// Scores start at 0 and never go below 0: a downvote is refused (409) when it would make the score negative.
export const SCORE_FLOOR_MESSAGE = 'A comment score cannot go below 0.';

export async function voteComment(req, res) {
  const value = req.body?.value;
  if (![1, -1, 0].includes(value)) throw httpError(400, 'value must be 1 (upvote), -1 (downvote) or 0 (clear).');

  // Every logged-in account can vote; joining the community is not required
  const { comment } = await findCommentWithCommunity(req.params.commentId);
  if (comment.status === 'removed') throw httpError(409, 'This comment has been removed.');

  const key = { comment: comment._id, user: req.user._id };
  const previous = (await CommentVote.findOne(key).select('value').lean())?.value ?? 0;
  const id = String(comment._id);
  const scoreNow = async () => (await voteTotals([comment._id], req.user._id)).score.get(id) ?? 0;

  if (value === -1 && (await scoreNow()) - previous - 1 < 0) throw httpError(409, SCORE_FLOOR_MESSAGE);

  await setVote(key, value);
  // Two downvotes at the same moment could both pass the check above: undo ours if the score went negative
  if (value === -1 && (await scoreNow()) < 0) {
    await setVote(key, previous);
    throw httpError(409, SCORE_FLOOR_MESSAGE);
  }

  const votes = await voteTotals([comment._id], req.user._id);
  // Taking back an upvote can leave more downvotes than upvotes; the score shown still never goes below 0
  res.json({ id, score: Math.max(0, votes.score.get(id) ?? 0), myVote: votes.mine.get(id) ?? 0 });
}

async function setVote(key, value) {
  if (value === 0) return CommentVote.deleteOne(key);
  try {
    await CommentVote.updateOne(key, { $set: { value }, $setOnInsert: key }, { upsert: true });
  } catch (err) {
    // Two clicks at the same moment: the unique index rejects the second insert; apply it as an update
    if (err.code !== 11000) throw err;
    await CommentVote.updateOne(key, { $set: { value } });
  }
}

// POST /api/comments/:commentId/reports { reason, details? } -> 201 (story U8)
export async function reportComment(req, res) {
  const reason = text(req.body?.reason);
  const details = text(req.body?.details);

  const fields = {};
  if (!reason) fields.reason = 'Select a reason.';
  else if (!REPORT_REASONS.includes(reason)) fields.reason = `Reason must be one of: ${REPORT_REASONS.join(', ')}.`;
  if (details.length > REPORT_DETAILS_MAX) fields.details = `Details must be ${REPORT_DETAILS_MAX} characters or fewer.`;
  if (Object.keys(fields).length) throw httpError(400, Object.values(fields)[0], { fields });

  const { comment, community } = await findCommentWithCommunity(req.params.commentId);
  if (comment.status === 'removed') throw httpError(409, 'This comment has already been removed.');
  if (comment.author.equals(req.user._id)) throw httpError(400, 'You cannot report your own comment.');

  try {
    const report = await Report.create({ comment: comment._id, reporter: req.user._id, reason, details, community });
    res.status(201).json({ id: report.id, comment: String(comment._id), reason, details, status: report.status });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'You have already reported this comment. A moderator will review it.');
    throw err;
  }
}
