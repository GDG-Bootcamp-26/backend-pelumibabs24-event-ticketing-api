import { Router } from 'express';
import { assignStaff, listStaff, removeStaff } from '../controllers/staffController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth, requireRole('organizer'));
router.post('/:eventId/staff', asyncHandler(assignStaff));
router.get('/:eventId/staff', asyncHandler(listStaff));
router.delete('/:eventId/staff/:userId', asyncHandler(removeStaff));
export default router;
