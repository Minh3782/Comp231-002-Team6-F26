import mongoose from 'mongoose';
import Comment from '../models/Comment.js';
import Community from '../models/Community.js';
import Discussion from '../models/Discussion.js';
import Post from '../models/Post.js';
import Report from '../models/Report.js';
import User from '../models/User.js';
import { httpError } from '../utils/httpError.js';

// Story M2: moderators review reported comments in the communities they moderate. Administrators see every community.
const ACTIONS = {
  dismiss: 'dismissed',
  remove_comment: 'comment_removed',
  ban_user: 'user_banned',
};
const LIST_LIMIT = 100;

// null means "every community" (administrator)
async function moderatedCommunityIds(user) {
  if (user.role === 'admin') return null;
  return Community.find({ moderators: user._id }).distinct('_id');
}

const inScope = (scope, communityId) => scope === null || scope.some((id) => id.equals(communityId));

const person = (u) => (u ? { id: String(u._id), name: u.name } : null);

// Builds the screen data: the report plus the comment, its author, and where it was posted
async function reportViews(reports) {
  const comments = await Comment.find({ _id: { $in: reports.map((r) => r.comment) } })
    .populate('author', 'name role banned')
    .lean();
  const commentById = new Map(comments.map((c) => [String(c._id), c]));
  const posts = await Post.find({ _id: { $in: comments.map((c) => c.post) } }).select('title discussion').lean();
  const postById = new Map(posts.map((p) => [String(p._id), p]));
  const discussions = await Discussion.find({ _id: { $in: posts.map((p) => p.discussion) } }).select('title').lean();
  const discussionById = new Map(discussions.map((d) => [String(d._id), d]));

  return reports.map((r) => {
    const comment = commentById.get(String(r.comment));
    const post = comment && postById.get(String(comment.post));
    const discussion = post && discussionById.get(String(post.discussion));
    return {
      id: String(r._id),
      reason: r.reason,
      details: r.details,
      status: r.status,
      resolution: r.resolution,
      createdAt: r.createdAt,
      resolvedAt: r.resolvedAt,
      reporter: person(r.reporter),
      resolvedBy: person(r.resolvedBy),
      community: r.community ? { id: String(r.community._id), name: r.community.name } : null,
      comment: comment
        ? {
            id: String(comment._id),
            body: comment.body,
            removed: comment.status === 'removed',
            createdAt: comment.createdAt,
            author: comment.author
              ? { ...person(comment.author), role: comment.author.role, banned: Boolean(comment.author.banned) }
              : null,
          }
        : null,
      post: post ? { id: String(post._id), title: post.title } : null,
      discussion: discussion ? { id: String(discussion._id), title: discussion.title } : null,
    };
  });
}

const populateReport = (query) =>
  query
    .populate('reporter', 'name')
    .populate('resolvedBy', 'name')
    .populate('community', 'name')
    .lean();

async function findReportInScope(reportId, user) {
  if (!mongoose.isObjectIdOrHexString(reportId)) throw httpError(400, 'Invalid report ID.');
  const report = await Report.findById(reportId).select('community comment status');
  if (!report) throw httpError(404, 'Report not found.');
  if (!inScope(await moderatedCommunityIds(user), report.community)) {
    throw httpError(403, 'You do not moderate the community this report belongs to.');
  }
  return report;
}

// GET /api/moderator/reports?status=open|resolved   (open is the default; open: oldest first, resolved: newest first)
export async function listReports(req, res) {
  const { status = 'open' } = req.query;
  if (!['open', 'resolved'].includes(status)) throw httpError(400, 'status must be "open" or "resolved".');

  const scope = await moderatedCommunityIds(req.user);
  const filter = { status, ...(scope && { community: { $in: scope } }) };
  const sort = status === 'open' ? { createdAt: 1, _id: 1 } : { resolvedAt: -1, _id: -1 };
  const reports = await populateReport(Report.find(filter).sort(sort).limit(LIST_LIMIT));
  res.json(await reportViews(reports));
}

// GET /api/moderator/reports/:reportId
export async function getReport(req, res) {
  const report = await findReportInScope(req.params.reportId, req.user);
  const [view] = await reportViews([await populateReport(Report.findById(report._id))]);
  res.json(view);
}

// POST /api/moderator/reports/:reportId/resolve { action: dismiss | remove_comment | ban_user }
export async function resolveReport(req, res) {
  const { action } = req.body ?? {};
  if (!Object.hasOwn(ACTIONS, action)) {
    throw httpError(400, 'Choose an action: dismiss, remove_comment or ban_user.', {
      fields: { action: 'Choose dismiss, remove comment or ban user.' },
    });
  }

  const report = await findReportInScope(req.params.reportId, req.user);
  if (report.status !== 'open') throw httpError(409, 'This report has already been resolved.');

  const comment = await Comment.findById(report.comment);
  const now = new Date();

  if (action === 'ban_user') {
    const author = comment && (await User.findById(comment.author).select('role'));
    if (!author) throw httpError(404, 'The comment author no longer exists.');
    // Moderators and administrators are not banned; remove their role first (DELETE /api/moderator/users/:userId/role)
    if (author.role !== 'user') {
      throw httpError(400, 'Moderators and administrators cannot be banned. Remove their role first, then ban the user.');
    }
  }

  // Claim the report first so two moderators cannot resolve it twice
  const resolution = ACTIONS[action];
  const resolvedFields = { status: 'resolved', resolution, resolvedBy: req.user._id, resolvedAt: now };
  const claimed = await Report.findOneAndUpdate({ _id: report._id, status: 'open' }, resolvedFields);
  if (!claimed) throw httpError(409, 'This report has already been resolved.');

  if (action !== 'dismiss' && comment) {
    // Removing (or banning the author) also takes the comment down
    await Comment.updateOne(
      { _id: comment._id, status: 'visible' },
      { status: 'removed', removedBy: req.user._id, removedAt: now },
    );
    // Other open reports about the same comment are settled by the same decision
    await Report.updateMany({ comment: comment._id, status: 'open' }, resolvedFields);
  }
  if (action === 'ban_user') {
    await User.updateOne({ _id: comment.author }, { banned: true, bannedAt: now, bannedBy: req.user._id });
  }

  const [view] = await reportViews([await populateReport(Report.findById(report._id))]);
  res.json(view);
}

const ROLE_NAMES = { moderator: 'moderator', admin: 'administrator' };

// DELETE /api/moderator/users/:userId/role -> { id, name, role: 'user' }
// Moderators and administrators cannot be banned; instead either of them can remove the other's role,
// which turns the account into a regular user (who can then be banned through a report).
export async function removeRole(req, res) {
  const { userId } = req.params;
  if (!mongoose.isObjectIdOrHexString(userId)) throw httpError(400, 'Invalid user ID.');
  if (req.user._id.equals(userId)) throw httpError(400, 'You cannot remove your own role.');

  const target = await User.findById(userId).select('name role');
  if (!target) throw httpError(404, 'User not found.');
  if (target.role === 'user') throw httpError(400, 'This account is already a regular user.');

  // Never leave the platform without an administrator
  if (target.role === 'admin' && (await User.countDocuments({ role: 'admin' })) <= 1) {
    throw httpError(409, 'This is the only administrator, so the role cannot be removed.');
  }

  const previous = target.role;
  // The role must still be the one we checked, so two people acting at once cannot both succeed
  const updated = await User.findOneAndUpdate({ _id: userId, role: previous }, { role: 'user' }, { returnDocument: 'after' });
  if (!updated) throw httpError(409, 'This account\'s role changed meanwhile. Reload and try again.');
  // A former moderator no longer moderates any community
  if (previous === 'moderator') await Community.updateMany({ moderators: updated._id }, { $pull: { moderators: updated._id } });

  res.json({
    id: updated.id,
    name: updated.name,
    role: updated.role,
    message: `${updated.name} is no longer ${previous === 'admin' ? 'an' : 'a'} ${ROLE_NAMES[previous]}.`,
  });
}
