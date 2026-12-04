import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getReport, listReports, removeRole, resolveReport } from '../controllers/moderatorController.js';

// M2: moderators (for the communities they moderate) and administrators (all communities)
const router = Router();

router.use(requireAuth, requireRole('moderator', 'admin'));
router.get('/reports', listReports);
router.get('/reports/:reportId', getReport);
router.post('/reports/:reportId/resolve', resolveReport);
// Moderators and administrators can remove each other's role (the account becomes a regular user)
router.delete('/users/:userId/role', removeRole);

export default router;
