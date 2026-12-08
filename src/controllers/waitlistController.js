import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { TicketTier } from '../models/TicketTier.js';
import { WaitlistEntry } from '../models/WaitlistEntry.js';
import { ApiError } from '../utils/ApiError.js';
import { requirePositiveInteger } from '../utils/validators.js';

export async function joinWaitlist(req, res) {
  const { eventId, tierId } = req.body;
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(tierId)) throw new ApiError(400, 'Valid eventId and tierId are required.');
  const quantity = requirePositiveInteger(req.body.quantity, 'quantity', { max: 10 });
  const event = await Event.findOne({ _id: eventId, isPublished: true });
  if (!event || event.endAt <= new Date()) throw new ApiError(404, 'Available published event not found.');
  const tier = await TicketTier.findOne({ _id: tierId, event: event._id });
  if (!tier) throw new ApiError(404, 'Ticket tier not found.');
  if (tier.quantity - tier.sold >= quantity) throw new ApiError(409, 'Tickets are currently available. Book directly instead of joining the waitlist.');
  const existing = await WaitlistEntry.findOne({ event: event._id, tier: tier._id, attendee: req.user._id, status: 'waiting' });
  if (existing) throw new ApiError(409, 'You are already on the waitlist for this ticket tier.');
  const entry = await WaitlistEntry.create({ event: event._id, tier: tier._id, attendee: req.user._id, quantity });
  return res.status(201).json({ success: true, data: { waitlistEntry: entry, message: 'You have been added to the waitlist. The organiser can review the queue when tickets become available.' } });
}

export async function listMyWaitlist(req, res) {
  const entries = await WaitlistEntry.find({ attendee: req.user._id }).populate('event', 'title startAt city').populate('tier', 'name priceCents').sort({ createdAt: -1 }).lean();
  return res.json({ success: true, data: { waitlist: entries } });
}

export async function leaveWaitlist(req, res) {
  if (!mongoose.isValidObjectId(req.params.entryId)) throw new ApiError(400, 'Waitlist entry ID is invalid.');
  const entry = await WaitlistEntry.findOneAndUpdate({ _id: req.params.entryId, attendee: req.user._id, status: 'waiting' }, { $set: { status: 'cancelled' } }, { new: true });
  if (!entry) throw new ApiError(404, 'Active waitlist entry not found.');
  return res.json({ success: true, data: { waitlistEntry: entry } });
}
