import mongoose from 'mongoose';

const ticketTierSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  priceCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  sold: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger }
}, { timestamps: true });

ticketTierSchema.virtual('available').get(function available() { return this.quantity - this.sold; });
export const TicketTier = mongoose.model('TicketTier', ticketTierSchema);
