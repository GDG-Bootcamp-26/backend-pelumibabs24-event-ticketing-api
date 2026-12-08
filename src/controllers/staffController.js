import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { EventStaff } from '../models/EventStaff.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { requireEmail } from '../utils/validators.js';

export async function assignStaff(req, res) {
  if (!mongoose.isValidObjectId(req.params.eventId)) throw new ApiError(400, 'Event ID is invalid.');
  const event = await Event.findOne({ _id: req.params.eventId, organizer: req.user._id });
  if (!event) throw new ApiError(404, 'Event not found.');
  const email = requireEmail(req.body.email);
  const user = await User.findOne({ email, role: 'attendee' }).select('_id name email');
  if (!user) throw new ApiError(404, 'Attendee account not found.');
  const assignment = await EventStaff.findOneAndUpdate(
    { event: event._id, user: user._id },
    { $set: { permission: 'checkin' } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).populate('user', 'name email');
  return res.status(201).json({ success: true, data: { staff: assignment } });
}

export async function listStaff(req, res) {
  if (!mongoose.isValidObjectId(req.params.eventId)) throw new ApiError(400, 'Event ID is invalid.');
  const event = await Event.findOne({ _id: req.params.eventId, organizer: req.user._id });
  if (!event) throw new ApiError(404, 'Event not found.');
  const staff = await EventStaff.find({ event: event._id }).populate('user', 'name email').sort({ createdAt: 1 }).lean();
  return res.json({ success: true, data: { staff } });
}

export async function removeStaff(req, res) {
  if (!mongoose.isValidObjectId(req.params.eventId) || !mongoose.isValidObjectId(req.params.userId)) throw new ApiError(400, 'Event ID or user ID is invalid.');
  const event = await Event.findOne({ _id: req.params.eventId, organizer: req.user._id });
  if (!event) throw new ApiError(404, 'Event not found.');
  const removed = await EventStaff.findOneAndDelete({ event: event._id, user: req.params.userId });
  if (!removed) throw new ApiError(404, 'Staff assignment not found.');
  return res.json({ success: true, data: { removed: true } });
}
