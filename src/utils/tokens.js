import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

export function createAccessToken(user) {
  return jwt.sign({ role: user.role, email: user.email }, env.authSecret, {
    subject: user.id ?? user._id.toString(),
    expiresIn: env.authExpiresIn,
    issuer: 'event-ticketing-api',
    audience: 'event-ticketing-client'
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.authSecret, {
    issuer: 'event-ticketing-api',
    audience: 'event-ticketing-client'
  });
}

export function createTicketToken(booking) {
  return jwt.sign({
    kind: 'event-ticket',
    bookingId: booking.id ?? booking._id.toString(),
    eventId: booking.event.toString(),
    attendeeId: booking.attendee.toString(),
    jti: randomUUID()
  }, env.ticketSecret, {
    expiresIn: env.ticketExpiresIn,
    issuer: 'event-ticketing-api',
    audience: 'event-ticket-checkin'
  });
}

export function verifyTicketToken(token) {
  const payload = jwt.verify(token, env.ticketSecret, {
    issuer: 'event-ticketing-api',
    audience: 'event-ticket-checkin'
  });
  if (payload.kind !== 'event-ticket' || !payload.bookingId || !payload.eventId || !payload.attendeeId) {
    throw new Error('Invalid ticket token.');
  }
  return payload;
}
