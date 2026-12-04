import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createPost, listPosts } from '../controllers/postController.js';
import { createComment, listComments } from '../controllers/commentController.js';

const router = Router();

// Every post route needs a logged-in user (any role)
router.use(requireAuth);
router.route('/').get(listPosts).post(createPost);
// U5/U6: comments and replies on a post
router.route('/:postId/comments').get(listComments).post(createComment);

export default router;
