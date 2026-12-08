import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  organizer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: '', maxlength: 5000 },
  venue: { type: String, required: true, trim: true, maxlength: 200 },
  city: { type: String, required: true, trim: true, maxlength: 100, index: true },
  startAt: { type: Date, required: true, index: true },
  endAt: { type: Date, required: true },
  isPublished: { type: Boolean, default: false, index: true }
}, { timestamps: true });

eventSchema.index({ isPublished: 1, city: 1, startAt: 1 });
export const Event = mongoose.model('Event', eventSchema);
