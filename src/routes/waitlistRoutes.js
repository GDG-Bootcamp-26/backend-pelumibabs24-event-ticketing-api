import { Router } from 'express';
import { joinWaitlist, listMyWaitlist, leaveWaitlist } from '../controllers/waitlistController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.post('/', requireAuth, requireRole('attendee'), asyncHandler(joinWaitlist));
router.get('/mine', requireAuth, requireRole('attendee'), asyncHandler(listMyWaitlist));
router.delete('/:entryId', requireAuth, requireRole('attendee'), asyncHandler(leaveWaitlist));
export default router;
