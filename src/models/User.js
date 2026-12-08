import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['attendee', 'organizer'], default: 'attendee', required: true }
}, { timestamps: true });

// The partial unique index guarantees that only one organizer account exists.
userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'organizer' } });

export const User = mongoose.model('User', userSchema);
