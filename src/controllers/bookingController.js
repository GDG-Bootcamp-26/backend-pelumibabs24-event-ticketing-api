import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { Event } from '../models/Event.js';
import { TicketTier } from '../models/TicketTier.js';
import { Booking } from '../models/Booking.js';
import { BookingIdempotency } from '../models/BookingIdempotency.js';
import { EventStaff } from '../models/EventStaff.js';
import { createTicketToken, verifyTicketToken } from '../utils/tokens.js';
import { ApiError } from '../utils/ApiError.js';
import { requirePositiveInteger } from '../utils/validators.js';

export async function createBooking(req, res) {
  const eventId = req.body.eventId;
  const tierId = req.body.tierId;
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(tierId)) throw new ApiError(400, 'Valid eventId and tierId are required.');
  const quantity = requirePositiveInteger(req.body.quantity, 'quantity', { max: 10 });
  const idempotencyKey = req.get('Idempotency-Key');
  if (idempotencyKey !== undefined && !/^[A-Za-z0-9._~-]{8,128}$/.test(idempotencyKey)) {
    throw new ApiError(400, 'Idempotency-Key must contain 8 to 128 letters, numbers, dots, underscores, tildes, or hyphens.');
  }
  const requestHash = idempotencyKey === undefined ? undefined : createHash('sha256').update(JSON.stringify({
    operation: 'create-booking',
    eventId: new mongoose.Types.ObjectId(eventId).toString(),
    tierId: new mongoose.Types.ObjectId(tierId).toString(),
    quantity
  })).digest('hex');
  let bookingId;
  let ticketToken;
  const session = await mongoose.startSession();
  let booking;
  let replay;
  try {
    try {
      await session.withTransaction(async () => {
        booking = undefined;
        replay = undefined;

        if (idempotencyKey !== undefined) {
          const prior = await BookingIdempotency.findOne({ attendee: req.user._id, key: idempotencyKey })
            .select('+requestHash +bookingSnapshot +ticketToken')
            .session(session);
          if (prior) {
            if (prior.requestHash !== requestHash) throw new ApiError(409, 'Idempotency-Key was already used with a different booking request.');
            replay = prior;
            return;
          }
        }

        const event = await Event.findOne({ _id: eventId, isPublished: true }).session(session);
        if (!event) throw new ApiError(404, 'Published event not found.');
        if (event.endAt <= new Date()) throw new ApiError(409, 'This event has already ended.');

        // Keep the capacity condition and increment in one transactional write.
        const tier = await TicketTier.findOneAndUpdate({
          _id: tierId,
          event: event._id,
          $expr: { $lte: [{ $add: ['$sold', quantity] }, '$quantity'] }
        }, { $inc: { sold: quantity } }, { new: true, session });
        if (!tier) throw new ApiError(409, 'The ticket tier was not found or does not have enough tickets available.');

        const totalPriceCents = tier.priceCents * quantity;
        if (!Number.isSafeInteger(totalPriceCents)) throw new ApiError(400, 'Booking total is outside the supported price range.');
        // Keep retryable transaction attempts tied to one booking ID and one token.
        bookingId ??= new mongoose.Types.ObjectId();
        ticketToken ??= createTicketToken({ _id: bookingId, event: event._id, attendee: req.user._id });
        [booking] = await Booking.create([{
          _id: bookingId,
          event: event._id, tier: tier._id, attendee: req.user._id, quantity,
          unitPriceCents: tier.priceCents, totalPriceCents, status: 'confirmed'
        }], { session });

        if (idempotencyKey !== undefined) {
          await BookingIdempotency.create([{
            attendee: req.user._id,
            key: idempotencyKey,
            requestHash,
            booking: booking._id,
            bookingSnapshot: booking.toObject(),
            ticketToken
          }], { session });
        }
      }, {
        readPreference: 'primary',
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' }
      });
    } catch (error) {
      // A simultaneous request may win the attendee/key unique index while this transaction is running.
      if (idempotencyKey === undefined || error?.code !== 11000) throw error;
      replay = await BookingIdempotency.findOne({ attendee: req.user._id, key: idempotencyKey })
        .select('+requestHash +bookingSnapshot +ticketToken');
      if (!replay) throw error;
      if (replay.requestHash !== requestHash) throw new ApiError(409, 'Idempotency-Key was already used with a different booking request.');
    }
  }
  finally { await session.endSession(); }

  if (replay) {
    return res.status(201).json({
      success: true,
      data: { booking: replay.bookingSnapshot, ticketToken: replay.ticketToken }
    });
  }
  return res.status(201).json({ success: true, data: { booking, ticketToken } });
}

export async function listMyBookings(req, res) {
  const bookings = await Booking.find({ attendee: req.user._id }).populate('event', 'title venue city startAt endAt').populate('tier', 'name').sort({ createdAt: -1 }).lean();
  return res.json({ success: true, data: { bookings } });
}

export async function cancelBooking(req, res) {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new ApiError(400, 'Booking ID is invalid.');
  const session = await mongoose.startSession();
  let booking;
  try {
    await session.withTransaction(async () => {
      booking = await Booking.findOneAndUpdate({
        _id: req.params.bookingId, attendee: req.user._id, status: 'confirmed', checkedInAt: null
      }, { $set: { status: 'cancelled' } }, { new: true, session });
      if (!booking) throw new ApiError(404, 'Active booking not found or it has already been checked in.');

      const inventory = await TicketTier.updateOne(
        { _id: booking.tier, sold: { $gte: booking.quantity } },
        { $inc: { sold: -booking.quantity } },
        { session }
      );
      if (inventory.matchedCount !== 1) throw new ApiError(409, 'Ticket inventory could not be restored.');
    }, {
      readPreference: 'primary',
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' }
    });
  }
  finally { await session.endSession(); }

  return res.json({ success: true, data: { booking } });
}

export async function checkIn(req, res) {
  const rawToken = req.body.ticketToken;
  if (typeof rawToken !== 'string' || rawToken.length < 20 || rawToken.length > 4096) throw new ApiError(400, 'A valid ticketToken is required.');
  let payload;
  try { payload = verifyTicketToken(rawToken); }
  catch { throw new ApiError(401, 'Ticket token is invalid or expired.'); }

  const event = await Event.findById(payload.eventId).select('organizer title');
  if (!event) throw new ApiError(404, 'Event not found.');
  let authorized = req.user.role === 'organizer' && event.organizer.toString() === req.user._id.toString();
  if (!authorized) authorized = Boolean(await EventStaff.exists({ event: event._id, user: req.user._id, permission: 'checkin' }));
  if (!authorized) throw new ApiError(403, 'You are not assigned to check in tickets for this event.');

  const booking = await Booking.findOneAndUpdate({
    _id: payload.bookingId,
    event: payload.eventId,
    attendee: payload.attendeeId,
    status: 'confirmed',
    checkedInAt: null
  }, { $set: { checkedInAt: new Date() } }, { new: true });
  if (!booking) throw new ApiError(409, 'This ticket has already been used, cancelled, or is invalid.');
  return res.json({ success: true, data: { checkedIn: true, bookingId: booking._id, eventId: event._id, checkedInAt: booking.checkedInAt } });
}
