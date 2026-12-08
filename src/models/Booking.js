import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  tier: { type: mongoose.Schema.Types.ObjectId, ref: 'TicketTier', required: true },
  attendee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  unitPriceCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  totalPriceCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed', index: true },
  checkedInAt: { type: Date, default: null }
}, { timestamps: true });

bookingSchema.index({ attendee: 1, createdAt: -1 });
export const Booking = mongoose.model('Booking', bookingSchema);
