import mongoose from 'mongoose';

// U6: a comment on a post, or a reply to another comment on the same post.
const commentSchema = new mongoose.Schema(
  {
    body: { type: String, required: true, trim: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    // null for a top-level comment; otherwise the comment this one replies to
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null },
    // M2: a moderator can remove a comment. It stays in the thread as "[removed]" so replies keep their place.
    status: { type: String, enum: ['visible', 'removed'], default: 'visible' },
    removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    removedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

commentSchema.index({ post: 1, createdAt: 1 });

export default mongoose.model('Comment', commentSchema);
