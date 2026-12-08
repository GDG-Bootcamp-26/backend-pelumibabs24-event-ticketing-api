import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { TicketTier } from '../models/TicketTier.js';
import { Booking } from '../models/Booking.js';
import { WaitlistEntry } from '../models/WaitlistEntry.js';
import { EventStaff } from '../models/EventStaff.js';
import { ApiError } from '../utils/ApiError.js';
import { requireDate, requireNonNegativeInteger, requireString } from '../utils/validators.js';
import { escapeRegex } from '../utils/validators.js';

export async function createEvent(req, res) {
  const { title, description = '', venue, city } = req.body;
  const startAt = requireDate(req.body.startAt, 'startAt');
  const endAt = requireDate(req.body.endAt, 'endAt');
  if (endAt <= startAt) throw new ApiError(400, 'endAt must be later than startAt.');
  const event = await Event.create({
    organizer: req.user._id,
    title: requireString(title, 'title', { min: 3, max: 160 }),
    description: requireString(description, 'description', { min: 0, max: 5000 }),
    venue: requireString(venue, 'venue', { min: 2, max: 200 }),
    city: requireString(city, 'city', { min: 2, max: 100 }),
    startAt, endAt
  });
  return res.status(201).json({ success: true, data: { event } });
}

export async function addTicketTier(req, res) {
  const event = await ownedEvent(req.params.eventId, req.user._id);
  if (event.isPublished) throw new ApiError(409, 'Unpublish the event before changing its ticket tiers.');
  const name = requireString(req.body.name, 'name', { min: 2, max: 80 });
  const priceCents = requireNonNegativeInteger(req.body.priceCents, 'priceCents');
  const quantity = requireNonNegativeInteger(req.body.quantity, 'quantity', { max: 100000 });
  if (quantity < 1) throw new ApiError(400, 'quantity must be at least 1.');
  const tier = await TicketTier.create({ event: event._id, name, priceCents, quantity });
  return res.status(201).json({ success: true, data: { tier } });
}

export async function publishEvent(req, res) {
  const event = await ownedEvent(req.params.eventId, req.user._id);
  if (event.endAt <= new Date()) throw new ApiError(400, 'A past event cannot be published.');
  if (await TicketTier.countDocuments({ event: event._id }) === 0) throw new ApiError(400, 'Add at least one ticket tier before publishing.');
  event.isPublished = true;
  await event.save();
  return res.json({ success: true, data: { event } });
}

export async function unpublishEvent(req, res) {
  const event = await ownedEvent(req.params.eventId, req.user._id);
  event.isPublished = false;
  await event.save();
  return res.json({ success: true, data: { event } });
}

export async function listEvents(req, res) {
  const filter = { isPublished: true };
  if (req.query.city) filter.city = new RegExp(`^${escapeRegex(String(req.query.city).trim())}$`, 'i');
  if (req.query.q) {
    const q = requireString(String(req.query.q), 'q', { min: 1, max: 100 });
    filter.$or = [
      { title: new RegExp(escapeRegex(q), 'i') },
      { description: new RegExp(escapeRegex(q), 'i') },
      { venue: new RegExp(escapeRegex(q), 'i') }
    ];
  }
  if (req.query.from || req.query.to) {
    filter.startAt = {};
    if (req.query.from) filter.startAt.$gte = requireDate(req.query.from, 'from');
    if (req.query.to) filter.startAt.$lte = requireDate(req.query.to, 'to');
    if (filter.startAt.$gte && filter.startAt.$lte && filter.startAt.$gte > filter.startAt.$lte) {
      throw new ApiError(400, 'from must be earlier than or equal to to.');
    }
  }
  if (req.query.maxPriceCents !== undefined) {
    const max = requireNonNegativeInteger(req.query.maxPriceCents, 'maxPriceCents');
    const eligibleEventIds = await TicketTier.distinct('event', { priceCents: { $lte: max } });
    filter._id = { $in: eligibleEventIds };
  }
  const page = parsePage(req.query.page, 'page');
  const limit = parsePage(req.query.limit, 'limit', 20, 100);
  if (req.query.sort !== undefined && !['soonest', 'latest'].includes(req.query.sort)) {
    throw new ApiError(400, 'sort must be either soonest or latest.');
  }
  const direction = req.query.sort === 'latest' ? -1 : 1;
  const [events, total] = await Promise.all([
    Event.find(filter).sort({ startAt: direction }).skip((page - 1) * limit).limit(limit).lean(),
    Event.countDocuments(filter)
  ]);
  const ids = events.map((event) => event._id);
  const tiers = await TicketTier.find({ event: { $in: ids } }).lean();
  const minPrices = new Map();
  for (const tier of tiers) {
    const current = minPrices.get(tier.event.toString());
    if (current === undefined || tier.priceCents < current) minPrices.set(tier.event.toString(), tier.priceCents);
  }
  const result = events.map((event) => ({ ...event, minPriceCents: minPrices.get(event._id.toString()) ?? null }));
  return res.json({ success: true, data: { events: result, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
}

export async function getEvent(req, res) {
  if (!mongoose.isValidObjectId(req.params.eventId)) throw new ApiError(400, 'Event ID is invalid.');
  const event = await Event.findById(req.params.eventId).lean();
  if (!event) throw new ApiError(404, 'Event not found.');
  const isOwner = req.user && req.user.role === 'organizer' && event.organizer.toString() === req.user._id.toString();
  if (!event.isPublished && !isOwner) throw new ApiError(404, 'Event not found.');
  const [tiers, bookingCount, waitlistCount, staff] = await Promise.all([
    TicketTier.find({ event: event._id }).lean(),
    Booking.countDocuments({ event: event._id, status: 'confirmed' }),
    WaitlistEntry.countDocuments({ event: event._id, status: 'waiting' }),
    EventStaff.countDocuments({ event: event._id })
  ]);
  return res.json({ success: true, data: { event, ticketTiers: tiers, ...(isOwner ? { overview: { confirmedBookings: bookingCount, waitingAttendees: waitlistCount, assignedStaff: staff } } : {}) } });
}

export async function listMyEvents(req, res) {
  const events = await Event.find({ organizer: req.user._id }).sort({ createdAt: -1 }).lean();
  return res.json({ success: true, data: { events } });
}

export async function getEventWaitlist(req, res) {
  const event = await ownedEvent(req.params.eventId, req.user._id);
  const entries = await WaitlistEntry.find({ event: event._id, status: 'waiting' })
    .populate('attendee', 'name email').populate('tier', 'name priceCents').sort({ createdAt: 1 }).lean();
  return res.json({ success: true, data: { waitlist: entries } });
}

async function ownedEvent(eventId, organizerId) {
  if (!mongoose.isValidObjectId(eventId)) throw new ApiError(400, 'Event ID is invalid.');
  const event = await Event.findOne({ _id: eventId, organizer: organizerId });
  if (!event) throw new ApiError(404, 'Event not found.');
  return event;
}

function parsePage(value, field, fallback = 1, max = 100) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) throw new ApiError(400, `${field} must be between 1 and ${max}.`);
  return parsed;
}
