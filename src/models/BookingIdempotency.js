import mongoose from 'mongoose';

const bookingIdempotencySchema = new mongoose.Schema({
  attendee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  key: { type: String, required: true, minlength: 8, maxlength: 128 },
  requestHash: { type: String, required: true, minlength: 64, maxlength: 64, select: false },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  bookingSnapshot: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
  ticketToken: { type: String, required: true, select: false }
}, { timestamps: true });

bookingIdempotencySchema.index({ attendee: 1, key: 1 }, { unique: true });

export const BookingIdempotency = mongoose.model('BookingIdempotency', bookingIdempotencySchema);
