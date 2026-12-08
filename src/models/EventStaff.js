import mongoose from 'mongoose';

const eventStaffSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  permission: { type: String, enum: ['checkin'], default: 'checkin' }
}, { timestamps: true });

eventStaffSchema.index({ event: 1, user: 1 }, { unique: true });
export const EventStaff = mongoose.model('EventStaff', eventStaffSchema);
