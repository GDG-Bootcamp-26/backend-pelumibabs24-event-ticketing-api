import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AUTH_SECRET = 'test_auth_secret_with_more_than_32_characters_123';
process.env.TICKET_TOKEN_SECRET = 'test_ticket_secret_with_more_than_32_characters_456';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test_event_ticketing';

const { createAccessToken, verifyAccessToken, createTicketToken, verifyTicketToken } = await import('../src/utils/tokens.js');

test('access tokens preserve identity and role', () => {
  const token = createAccessToken({ _id: '507f1f77bcf86cd799439011', email: 'attendee@example.com', role: 'attendee' });
  const payload = verifyAccessToken(token);
  assert.equal(payload.sub, '507f1f77bcf86cd799439011');
  assert.equal(payload.role, 'attendee');
  assert.equal(payload.email, 'attendee@example.com');
});

test('access tokens reject tampering', () => {
  const token = createAccessToken({ _id: '507f1f77bcf86cd799439011', email: 'a@example.com', role: 'attendee' });
  const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
  assert.throws(() => verifyAccessToken(tampered));
});

test('ticket tokens bind the booking, event, and attendee', () => {
  const token = createTicketToken({
    _id: '507f1f77bcf86cd799439012',
    event: '507f1f77bcf86cd799439013',
    attendee: '507f1f77bcf86cd799439014'
  });
  const payload = verifyTicketToken(token);
  assert.equal(payload.bookingId, '507f1f77bcf86cd799439012');
  assert.equal(payload.eventId, '507f1f77bcf86cd799439013');
  assert.equal(payload.attendeeId, '507f1f77bcf86cd799439014');
  assert.equal(payload.kind, 'event-ticket');
});

test('ticket tokens reject altered signatures', () => {
  const token = createTicketToken({ _id: '507f1f77bcf86cd799439012', event: '507f1f77bcf86cd799439013', attendee: '507f1f77bcf86cd799439014' });
  const parts = token.split('.');
  parts[1] = `${parts[1].slice(0, -1)}${parts[1].endsWith('a') ? 'b' : 'a'}`;
  assert.throws(() => verifyTicketToken(parts.join('.')));
});
