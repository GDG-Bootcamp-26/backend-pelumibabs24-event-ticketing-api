import { Router } from 'express';
import authRoutes from './authRoutes.js';
import eventRoutes from './eventRoutes.js';
import bookingRoutes from './bookingRoutes.js';
import waitlistRoutes from './waitlistRoutes.js';
import staffRoutes from './staffRoutes.js';

const router = Router();
router.use('/auth', authRoutes);
router.use('/events', eventRoutes);
router.use('/bookings', bookingRoutes);
router.use('/waitlist', waitlistRoutes);
router.use('/events', staffRoutes);
export default router;
