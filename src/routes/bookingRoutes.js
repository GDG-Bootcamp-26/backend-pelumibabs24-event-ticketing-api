import { Router } from 'express';
import { createBooking, listMyBookings, cancelBooking, checkIn } from '../controllers/bookingController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { bookingLimiter, checkinLimiter } from '../middleware/rateLimiters.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.post('/', requireAuth, requireRole('attendee'), bookingLimiter, asyncHandler(createBooking));
router.get('/mine', requireAuth, requireRole('attendee'), asyncHandler(listMyBookings));
router.post('/:bookingId/cancel', requireAuth, requireRole('attendee'), asyncHandler(cancelBooking));
router.post('/check-in', requireAuth, requireRole('attendee', 'organizer'), checkinLimiter, asyncHandler(checkIn));
export default router;
