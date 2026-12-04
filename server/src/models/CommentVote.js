import mongoose from 'mongoose';

// U6: one vote per user per comment (+1 upvote, -1 downvote). The unique index blocks duplicate votes.
const commentVoteSchema = new mongoose.Schema(
  {
    comment: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    value: { type: Number, enum: [1, -1], required: true },
  },
  { timestamps: true },
);

commentVoteSchema.index({ comment: 1, user: 1 }, { unique: true });

export default mongoose.model('CommentVote', commentVoteSchema);
