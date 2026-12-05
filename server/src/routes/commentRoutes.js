import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { reportComment, voteComment } from '../controllers/commentController.js';

const router = Router();

router.use(requireAuth);
router.put('/:commentId/vote', voteComment); // U6
router.post('/:commentId/reports', reportComment); // U8

export default router;
