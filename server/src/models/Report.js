import mongoose from 'mongoose';

export const REPORT_REASONS = ['spam', 'harassment', 'off-topic', 'other'];
export const RESOLUTIONS = ['dismissed', 'comment_removed', 'user_banned'];

// U8: a user reports a comment with a reason. M2: a moderator resolves it.
const reportSchema = new mongoose.Schema(
  {
    comment: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', required: true },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, trim: true, default: '' },
    // Copied from the comment's discussion when the report is made, so moderators can filter by their communities
    community: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    resolution: { type: String, enum: [...RESOLUTIONS, null], default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

reportSchema.index({ community: 1, status: 1, createdAt: -1 });
// A user can have only one open report on the same comment
reportSchema.index(
  { comment: 1, reporter: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } },
);

export default mongoose.model('Report', reportSchema);
