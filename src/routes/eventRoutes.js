import { Router } from 'express';
import { createEvent, addTicketTier, publishEvent, unpublishEvent, listEvents, getEvent, listMyEvents, getEventWaitlist } from '../controllers/eventController.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.get('/', asyncHandler(listEvents));
router.get('/mine', requireAuth, requireRole('organizer'), asyncHandler(listMyEvents));
router.post('/', requireAuth, requireRole('organizer'), asyncHandler(createEvent));
router.get('/:eventId', optionalAuth, asyncHandler(getEvent));
router.post('/:eventId/tiers', requireAuth, requireRole('organizer'), asyncHandler(addTicketTier));
router.post('/:eventId/publish', requireAuth, requireRole('organizer'), asyncHandler(publishEvent));
router.post('/:eventId/unpublish', requireAuth, requireRole('organizer'), asyncHandler(unpublishEvent));
router.get('/:eventId/waitlist', requireAuth, requireRole('organizer'), asyncHandler(getEventWaitlist));
export default router;
