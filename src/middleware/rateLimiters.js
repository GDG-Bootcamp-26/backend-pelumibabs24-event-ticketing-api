import { rateLimit } from 'express-rate-limit';

const common = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many requests. Please try again later.' } }
};

export const authLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 10 });
export const bookingLimiter = rateLimit({ ...common, windowMs: 60 * 1000, limit: 10 });
export const checkinLimiter = rateLimit({ ...common, windowMs: 60 * 1000, limit: 30 });
