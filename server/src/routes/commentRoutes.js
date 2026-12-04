import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { voteComment } from '../controllers/commentController.js';

const router = Router();

router.use(requireAuth);
router.put('/:commentId/vote', voteComment); // U6

export default router;
