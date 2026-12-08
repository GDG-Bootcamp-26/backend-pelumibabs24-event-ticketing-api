import mongoose from 'mongoose';

const waitlistEntrySchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  tier: { type: mongoose.Schema.Types.ObjectId, ref: 'TicketTier', required: true },
  attendee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  status: { type: String, enum: ['waiting', 'fulfilled', 'cancelled'], default: 'waiting' }
}, { timestamps: true });

waitlistEntrySchema.index({ event: 1, tier: 1, status: 1, createdAt: 1 });
waitlistEntrySchema.index(
  { event: 1, tier: 1, attendee: 1 },
  { unique: true, partialFilterExpression: { status: 'waiting' } }
);
export const WaitlistEntry = mongoose.model('WaitlistEntry', waitlistEntrySchema);
