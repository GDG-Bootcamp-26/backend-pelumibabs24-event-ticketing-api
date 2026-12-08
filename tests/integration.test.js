import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ApiError } from '../src/utils/ApiError.js';

const testSecrets = {
  auth: 'integration_auth_secret_with_at_least_32_chars',
  ticket: 'integration_ticket_secret_with_at_least_32_chars'
};

let replicaSet;
let app;
let models;
let tokenUtils;
let organizer;
let organizerToken;
let attendee;
let attendeeToken;
let requestIp = 0;

function client(token) {
  const ip = `198.51.100.${(requestIp++ % 250) + 1}`;
  const makeRequest = (method, path) => {
    const pending = request(app)[method](path).set('X-Forwarded-For', ip);
    return token ? pending.set('Authorization', `Bearer ${token}`) : pending;
  };
  return {
    get: (path) => makeRequest('get', path),
    post: (path) => makeRequest('post', path),
    delete: (path) => makeRequest('delete', path)
  };
}

const api = () => client();
const bearer = (token) => client(token);

async function seedAttendee(email) {
  const passwordHash = await bcrypt.hash('StrongPassword123', 4);
  const user = await models.User.create({ name: 'Test Staff', email, passwordHash, role: 'attendee' });
  return { user, token: tokenUtils.createAccessToken(user) };
}

async function createEvent({ title = 'Integration Event', city = 'Lagos', quantity = 5, priceCents = 500, published = true } = {}) {
  const startAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const endAt = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString();
  const created = await bearer(organizerToken).post('/api/events').send({
    title, description: 'Integration test event', venue: 'Test Hall', city, startAt, endAt
  }).expect(201);
  const event = created.body.data.event;
  const tierResponse = await bearer(organizerToken).post(`/api/events/${event._id}/tiers`).send({
    name: 'General', priceCents, quantity
  }).expect(201);
  const tier = tierResponse.body.data.tier;
  if (published) await bearer(organizerToken).post(`/api/events/${event._id}/publish`).expect(200);
  return { event, tier };
}

async function assertInventoryMatchesBookings(tierId) {
  const [tier, bookings] = await Promise.all([
    models.TicketTier.findById(tierId),
    models.Booking.find({ tier: tierId })
  ]);
  const confirmedQuantity = bookings
    .filter((booking) => booking.status === 'confirmed')
    .reduce((total, booking) => total + booking.quantity, 0);
  assert.equal(tier.sold, confirmedQuantity);
  assert.equal(tier.available, tier.quantity - confirmedQuantity);
  return { tier, bookings };
}

before(async () => {
  // Prevent dotenv/config from reading any project or user .env file in this worker.
  process.env.DOTENV_CONFIG_PATH = '/dev/null';
  process.env.AUTH_SECRET = testSecrets.auth;
  process.env.TICKET_TOKEN_SECRET = testSecrets.ticket;
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/not-used';

  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const uri = replicaSet.getUri('event_ticketing_integration');
  const parsedUri = new URL(uri);
  assert.equal(parsedUri.hostname, '127.0.0.1');
  assert.equal(parsedUri.pathname, '/event_ticketing_integration');
  process.env.MONGODB_URI = uri;

  const appModule = await import('../src/app.js');
  app = appModule.createApp();
  // Trust the loopback test client so each request can use its own limiter key.
  app.set('trust proxy', 'loopback');
  models = {
    User: (await import('../src/models/User.js')).User,
    Event: (await import('../src/models/Event.js')).Event,
    TicketTier: (await import('../src/models/TicketTier.js')).TicketTier,
    Booking: (await import('../src/models/Booking.js')).Booking,
    BookingIdempotency: (await import('../src/models/BookingIdempotency.js')).BookingIdempotency,
    EventStaff: (await import('../src/models/EventStaff.js')).EventStaff,
    WaitlistEntry: (await import('../src/models/WaitlistEntry.js')).WaitlistEntry
  };
  tokenUtils = await import('../src/utils/tokens.js');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all(Object.values(models).map((model) => model.init()));

  const passwordHash = await bcrypt.hash('OrganizerPassword123', 4);
  organizer = await models.User.create({ name: 'Test Organizer', email: 'organizer@test.invalid', passwordHash, role: 'organizer' });
  organizerToken = tokenUtils.createAccessToken(organizer);
});

after(async () => {
  if (mongoose.connection.readyState === 1) {
    // Remove only rows in this isolated in-memory database; never drop any database.
    await Promise.all(Object.values(models ?? {}).map((model) => model.deleteMany({})));
    await mongoose.disconnect();
  }
  if (replicaSet) await replicaSet.stop();
});

test('attendee registration, login, password hashing, roles and authentication checks', async () => {
  const registration = await api().post('/api/auth/register').send({
    name: 'Integration Attendee', email: 'attendee@test.invalid', password: 'StrongPassword123'
  }).expect(201);
  attendee = registration.body.data.user;
  attendeeToken = registration.body.data.token;
  assert.equal(attendee.role, 'attendee');
  assert.equal('passwordHash' in attendee, false);

  const storedUser = await models.User.findById(attendee.id).select('+passwordHash');
  assert.ok(storedUser.passwordHash.startsWith('$2'));
  assert.equal(await bcrypt.compare('StrongPassword123', storedUser.passwordHash), true);
  assert.equal(await bcrypt.compare('WrongPassword123', storedUser.passwordHash), false);

  await api().post('/api/auth/register').send({
    name: 'Duplicate Attendee', email: 'ATTENDEE@test.invalid', password: 'StrongPassword123'
  }).expect(409);
  await api().post('/api/auth/register').send({
    name: 'Invalid Email', email: 'bad-email', password: 'StrongPassword123'
  }).expect(400);
  await api().post('/api/auth/register').send({
    name: 'Weak Password', email: 'weak@test.invalid', password: 'weak'
  }).expect(400);

  const login = await api().post('/api/auth/login').send({
    email: 'ATTENDEE@test.invalid', password: 'StrongPassword123'
  }).expect(200);
  assert.equal(login.body.data.user.id, attendee.id);
  assert.equal(tokenUtils.verifyAccessToken(login.body.data.token).sub, attendee.id);
  await api().post('/api/auth/login').send({
    email: 'attendee@test.invalid', password: 'WrongPassword123'
  }).expect(401);
  const organizerLogin = await api().post('/api/auth/login').send({
    email: 'organizer@test.invalid', password: 'OrganizerPassword123'
  }).expect(200);
  assert.equal(organizerLogin.body.data.user.role, 'organizer');

  await api().get('/api/auth/me').expect(401);
  await bearer('invalid.token.signature').get('/api/auth/me').expect(401);
  const tampered = `${attendeeToken.slice(0, -1)}${attendeeToken.endsWith('a') ? 'b' : 'a'}`;
  await bearer(tampered).get('/api/auth/me').expect(401);
  const me = await bearer(attendeeToken).get('/api/auth/me').expect(200);
  assert.equal(me.body.data.user.email, 'attendee@test.invalid');
});

test('organizer event lifecycle, visibility, ownership and public search filters', async () => {
  const startAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const endAt = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString();
  const created = await bearer(organizerToken).post('/api/events').send({
    title: 'Lagos Search Meetup', description: 'Node.js community event', venue: 'Test Hall', city: 'Lagos', startAt, endAt
  }).expect(201);
  const eventId = created.body.data.event._id;
  assert.equal(created.body.data.event.isPublished, false);
  await bearer(attendeeToken).post('/api/events').send({ title: 'No Access', venue: 'Test', city: 'Lagos', startAt, endAt }).expect(403);
  await api().get(`/api/events/${eventId}`).expect(404);
  await bearer(attendeeToken).get(`/api/events/${eventId}`).expect(404);
  await bearer(attendeeToken).post(`/api/events/${eventId}/tiers`).send({ name: 'General', priceCents: 500, quantity: 5 }).expect(403);
  const originalOwner = created.body.data.event.organizer;
  await models.Event.updateOne({ _id: eventId }, { $set: { organizer: new mongoose.Types.ObjectId() } });
  await bearer(organizerToken).post(`/api/events/${eventId}/tiers`).send({ name: 'General', priceCents: 500, quantity: 5 }).expect(404);
  await bearer(organizerToken).post(`/api/events/${eventId}/publish`).expect(404);
  await models.Event.updateOne({ _id: eventId }, { $set: { organizer: originalOwner } });

  await bearer(organizerToken).post(`/api/events/${eventId}/tiers`).send({ name: 'General', priceCents: -1, quantity: 5 }).expect(400);
  await bearer(organizerToken).post(`/api/events/${eventId}/tiers`).send({ name: 'General', priceCents: 500, quantity: 0 }).expect(400);
  await bearer(organizerToken).post(`/api/events/${eventId}/tiers`).send({ name: 'General', priceCents: 500, quantity: 5 }).expect(201);
  await bearer(organizerToken).post(`/api/events/${eventId}/publish`).expect(200);

  const publicEvent = await api().get(`/api/events/${eventId}`).expect(200);
  assert.equal(publicEvent.body.data.ticketTiers[0].priceCents, 500);
  assert.equal(publicEvent.body.data.event.isPublished, true);
  const city = await api().get('/api/events').query({ city: 'lagos' }).expect(200);
  assert.ok(city.body.data.events.some((event) => event._id === eventId));
  const text = await api().get('/api/events').query({ q: 'Node.js', city: 'Lagos' }).expect(200);
  assert.ok(text.body.data.events.some((event) => event._id === eventId));
  const dateAndPrice = await api().get('/api/events').query({ from: startAt, to: endAt, maxPriceCents: 500 }).expect(200);
  assert.ok(dateAndPrice.body.data.events.some((event) => event._id === eventId));
  const tooCheap = await api().get('/api/events').query({ maxPriceCents: 499 }).expect(200);
  assert.equal(tooCheap.body.data.events.some((event) => event._id === eventId), false);

  await bearer(organizerToken).post(`/api/events/${eventId}/unpublish`).expect(200);
  await api().get(`/api/events/${eventId}`).expect(404);
  await bearer(organizerToken).get(`/api/events/${eventId}`).expect(200);
});

test('booking rejects unavailable input and concurrent purchases cannot oversell; cancellation releases stock', async () => {
  assert.ok(attendeeToken, 'authentication test should have created the attendee');
  const { event, tier } = await createEvent({ title: 'Capacity Test', quantity: 3, priceCents: 250 });
  const unpublished = await createEvent({ title: 'Draft Capacity Test', quantity: 2, published: false });

  await bearer(attendeeToken).post('/api/bookings').send({ eventId: unpublished.event._id, tierId: unpublished.tier._id, quantity: 1 }).expect(404);
  await bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 0 }).expect(400);

  const responses = await Promise.all(Array.from({ length: 8 }, () =>
    bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 1 })
  ));
  const createdBookings = responses.filter((response) => response.status === 201);
  const rejectedBookings = responses.filter((response) => response.status === 409);
  assert.equal(createdBookings.length, 3);
  assert.equal(rejectedBookings.length, 5);
  assert.ok(createdBookings.every((response) => response.body.data.booking.status === 'confirmed'));
  assert.ok(createdBookings.every((response) => response.body.data.booking.totalPriceCents === 250));
  assert.ok(createdBookings.every((response) => tokenUtils.verifyTicketToken(response.body.data.ticketToken).attendeeId === attendee.id));

  const storedBookings = await models.Booking.find({ event: event._id, status: 'confirmed' });
  const storedTier = await models.TicketTier.findById(tier._id);
  assert.equal(storedBookings.length, 3);
  assert.equal(storedBookings.reduce((sum, booking) => sum + booking.quantity, 0), 3);
  assert.equal(storedTier.sold, 3);

  const bookingId = createdBookings[0].body.data.booking._id;
  const cancelled = await bearer(attendeeToken).post(`/api/bookings/${bookingId}/cancel`).expect(200);
  assert.equal(cancelled.body.data.booking.status, 'cancelled');
  await bearer(attendeeToken).post(`/api/bookings/${bookingId}/cancel`).expect(404);
  assert.equal((await models.TicketTier.findById(tier._id)).sold, 2);
  assert.equal((await models.Booking.findById(bookingId)).status, 'cancelled');
});

test('booking idempotency replays original results, handles races, scopes by attendee and rolls back', async () => {
  const { event, tier } = await createEvent({ title: 'Idempotency Test', quantity: 12, priceCents: 450 });
  const key = 'smoke-key-shared-1234';
  await bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', 'short')
    .send({ eventId: event._id, tierId: tier._id, quantity: 1 }).expect(400);
  const first = await bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', key)
    .send({ eventId: event._id, tierId: tier._id, quantity: 1 }).expect(201);
  const repeated = await bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', key)
    .send({ eventId: event._id, tierId: tier._id, quantity: 1 }).expect(201);
  assert.deepEqual(repeated.body.data, first.body.data);
  assert.equal(await models.Booking.countDocuments({ event: event._id }), 1);
  assert.equal((await models.TicketTier.findById(tier._id)).sold, 1);

  await bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', key)
    .send({ eventId: event._id, tierId: tier._id, quantity: 2 }).expect(409);
  assert.equal((await models.TicketTier.findById(tier._id)).sold, 1);

  const otherAttendee = await seedAttendee('idempotency-other@test.invalid');
  const otherBooking = await bearer(otherAttendee.token).post('/api/bookings').set('Idempotency-Key', key)
    .send({ eventId: event._id, tierId: tier._id, quantity: 1 }).expect(201);
  assert.notEqual(otherBooking.body.data.booking._id, first.body.data.booking._id);
  assert.equal(await models.BookingIdempotency.countDocuments({ key }), 2);

  const concurrentKey = 'smoke-key-concurrent-1234';
  const concurrentResponses = await Promise.all(Array.from({ length: 5 }, () =>
    bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', concurrentKey)
      .send({ eventId: event._id, tierId: tier._id, quantity: 1 })
  ));
  assert.ok(concurrentResponses.every((response) => response.status === 201), JSON.stringify(concurrentResponses.map((response) => response.status)));
  assert.equal(new Set(concurrentResponses.map((response) => response.body.data.booking._id)).size, 1);
  assert.equal(await models.Booking.countDocuments({ event: event._id }), 3);
  assert.equal((await models.TicketTier.findById(tier._id)).sold, 3);

  const failed = await createEvent({ title: 'Idempotency Rollback Test', quantity: 3 });
  const originalCreate = models.BookingIdempotency.create;
  models.BookingIdempotency.create = async () => { throw new ApiError(503, 'Injected idempotency persistence failure.'); };
  try {
    await bearer(attendeeToken).post('/api/bookings').set('Idempotency-Key', 'failed-write-key-1234')
      .send({ eventId: failed.event._id, tierId: failed.tier._id, quantity: 2 }).expect(503);
  } finally {
    models.BookingIdempotency.create = originalCreate;
  }
  const failedState = await assertInventoryMatchesBookings(failed.tier._id);
  assert.equal(failedState.tier.sold, 0);
  assert.equal(failedState.bookings.length, 0);
  assert.equal(await models.BookingIdempotency.countDocuments({ key: 'failed-write-key-1234' }), 0);

  const legacy = await createEvent({ title: 'No Idempotency Header Test', quantity: 3 });
  const unkeyedOne = await bearer(attendeeToken).post('/api/bookings')
    .send({ eventId: legacy.event._id, tierId: legacy.tier._id, quantity: 1 }).expect(201);
  const unkeyedTwo = await bearer(attendeeToken).post('/api/bookings')
    .send({ eventId: legacy.event._id, tierId: legacy.tier._id, quantity: 1 }).expect(201);
  assert.notEqual(unkeyedOne.body.data.booking._id, unkeyedTwo.body.data.booking._id);
  assert.equal((await models.TicketTier.findById(legacy.tier._id)).sold, 2);
  assert.equal(await models.BookingIdempotency.countDocuments({ attendee: attendee.id }), 2);
});

test('booking transaction rolls back reservation on write failure and retries transient transaction errors safely', async () => {
  const { event, tier } = await createEvent({ title: 'Booking Rollback Test', quantity: 4, priceCents: 900 });
  const originalCreate = models.Booking.create;

  models.Booking.create = async () => { throw new ApiError(503, 'Injected booking persistence failure.'); };
  try {
    await bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 2 }).expect(503);
  } finally {
    models.Booking.create = originalCreate;
  }

  const failedBookingState = await assertInventoryMatchesBookings(tier._id);
  assert.equal(failedBookingState.tier.sold, 0);
  assert.equal(failedBookingState.bookings.length, 0);

  let retryInjected = false;
  let createCalls = 0;
  models.Booking.create = async function (...args) {
    createCalls += 1;
    if (!retryInjected) {
      retryInjected = true;
      throw new mongoose.mongo.MongoServerError({
        message: 'Injected transient transaction error.',
        errorLabels: ['TransientTransactionError']
      });
    }
    return originalCreate.apply(this, args);
  };
  let response;
  try {
    response = await bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 2 });
  } finally {
    models.Booking.create = originalCreate;
  }

  assert.equal(response.status, 201, response.text);
  assert.equal(retryInjected, true);
  assert.ok(createCalls >= 2, `expected transaction callback retry, received ${createCalls} create call(s)`);
  const { tier: savedTier, bookings } = await assertInventoryMatchesBookings(tier._id);
  assert.equal(savedTier.sold, 2);
  assert.equal(bookings.filter((booking) => booking.status === 'confirmed').length, 1);
  assert.equal(bookings.length, 1);
});

test('cancellation transaction rolls back, restores inventory once and serializes concurrent cancellations', async () => {
  const { event, tier } = await createEvent({ title: 'Cancellation Transaction Test', quantity: 5, priceCents: 300 });
  const bookingResponse = await bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 2 }).expect(201);
  const bookingId = bookingResponse.body.data.booking._id;
  const originalUpdateOne = models.TicketTier.updateOne;

  models.TicketTier.updateOne = async function (...args) {
    await originalUpdateOne.apply(this, args);
    throw new ApiError(503, 'Injected failure after inventory restoration.');
  };
  try {
    await bearer(attendeeToken).post(`/api/bookings/${bookingId}/cancel`).expect(503);
  } finally {
    models.TicketTier.updateOne = originalUpdateOne;
  }

  let state = await assertInventoryMatchesBookings(tier._id);
  assert.equal(state.bookings.find((booking) => booking.id === bookingId).status, 'confirmed');
  assert.equal(state.tier.sold, 2);
  assert.equal(state.tier.available, 3);

  await bearer(attendeeToken).post(`/api/bookings/${bookingId}/cancel`).expect(200);
  await bearer(attendeeToken).post(`/api/bookings/${bookingId}/cancel`).expect(404);
  state = await assertInventoryMatchesBookings(tier._id);
  assert.equal(state.bookings.find((booking) => booking.id === bookingId).status, 'cancelled');
  assert.equal(state.tier.sold, 0);
  assert.equal(state.tier.available, 5);

  const concurrentBooking = await bearer(attendeeToken).post('/api/bookings').send({ eventId: event._id, tierId: tier._id, quantity: 2 }).expect(201);
  const concurrentCancellations = await Promise.all([
    bearer(attendeeToken).post(`/api/bookings/${concurrentBooking.body.data.booking._id}/cancel`),
    bearer(attendeeToken).post(`/api/bookings/${concurrentBooking.body.data.booking._id}/cancel`)
  ]);
  assert.deepEqual(concurrentCancellations.map((response) => response.status).sort(), [200, 404]);

  state = await assertInventoryMatchesBookings(tier._id);
  assert.equal(state.bookings.filter((booking) => booking.status === 'confirmed').length, 0);
  assert.equal(state.bookings.filter((booking) => booking.status === 'cancelled').length, 2);
  assert.equal(state.tier.sold, 0);
  assert.equal(state.tier.available, 5);
});

test('ticket signatures, event-scoped staff permissions and single-use concurrent check-in', async () => {
  const assignedStaff = await seedAttendee('assigned-staff@test.invalid');
  const unassigned = await seedAttendee('unassigned-staff@test.invalid');
  const first = await createEvent({ title: 'Check-in Event One', quantity: 4 });
  const second = await createEvent({ title: 'Check-in Event Two', quantity: 2 });
  const firstBooking = await bearer(attendeeToken).post('/api/bookings').send({ eventId: first.event._id, tierId: first.tier._id, quantity: 1 }).expect(201);
  const secondBooking = await bearer(attendeeToken).post('/api/bookings').send({ eventId: second.event._id, tierId: second.tier._id, quantity: 1 }).expect(201);
  const firstToken = firstBooking.body.data.ticketToken;
  const secondToken = secondBooking.body.data.ticketToken;
  const claims = tokenUtils.verifyTicketToken(firstToken);
  assert.equal(claims.bookingId, firstBooking.body.data.booking._id);
  assert.equal(claims.eventId, first.event._id);
  assert.equal(claims.attendeeId, attendee.id);

  const tampered = `${firstToken.slice(0, -1)}${firstToken.endsWith('a') ? 'b' : 'a'}`;
  await bearer(organizerToken).post('/api/bookings/check-in').send({ ticketToken: tampered }).expect(401);
  await bearer(unassigned.token).post('/api/bookings/check-in').send({ ticketToken: firstToken }).expect(403);
  await bearer(attendeeToken).post(`/api/events/${first.event._id}/staff`).send({ email: assignedStaff.user.email }).expect(403);
  await bearer(organizerToken).post(`/api/events/${first.event._id}/staff`).send({ email: assignedStaff.user.email }).expect(201);
  await bearer(assignedStaff.token).post('/api/bookings/check-in').send({ ticketToken: secondToken }).expect(403);
  await bearer(assignedStaff.token).post('/api/bookings/check-in').send({ ticketToken: firstToken }).expect(200);
  await bearer(assignedStaff.token).post('/api/bookings/check-in').send({ ticketToken: firstToken }).expect(409);

  const concurrentBooking = await bearer(attendeeToken).post('/api/bookings').send({ eventId: first.event._id, tierId: first.tier._id, quantity: 1 }).expect(201);
  const checkIns = await Promise.all([
    bearer(organizerToken).post('/api/bookings/check-in').send({ ticketToken: concurrentBooking.body.data.ticketToken }),
    bearer(organizerToken).post('/api/bookings/check-in').send({ ticketToken: concurrentBooking.body.data.ticketToken })
  ]);
  assert.deepEqual(checkIns.map((response) => response.status).sort(), [200, 409]);
  assert.ok(await models.Booking.exists({ _id: concurrentBooking.body.data.booking._id, checkedInAt: { $ne: null } }));

  const cancelledBooking = await bearer(attendeeToken).post('/api/bookings').send({ eventId: second.event._id, tierId: second.tier._id, quantity: 1 }).expect(201);
  await bearer(attendeeToken).post(`/api/bookings/${cancelledBooking.body.data.booking._id}/cancel`).expect(200);
  await bearer(organizerToken).post('/api/bookings/check-in').send({ ticketToken: cancelledBooking.body.data.ticketToken }).expect(409);
});

test('waitlist entries persist, reject duplicates and return in queue order', async () => {
  const secondAttendee = await seedAttendee('waitlist-second@test.invalid');
  const { event, tier } = await createEvent({ title: 'Waitlist Test', quantity: 1 });
  await models.TicketTier.updateOne({ _id: tier._id }, { $set: { sold: 1 } });

  const joins = await Promise.all([
    bearer(attendeeToken).post('/api/waitlist').send({ eventId: event._id, tierId: tier._id, quantity: 1 }),
    bearer(attendeeToken).post('/api/waitlist').send({ eventId: event._id, tierId: tier._id, quantity: 1 })
  ]);
  assert.deepEqual(joins.map((response) => response.status).sort(), [201, 409]);
  await new Promise((resolve) => setTimeout(resolve, 15));
  await bearer(secondAttendee.token).post('/api/waitlist').send({ eventId: event._id, tierId: tier._id, quantity: 1 }).expect(201);

  const queue = await bearer(organizerToken).get(`/api/events/${event._id}/waitlist`).expect(200);
  assert.equal(queue.body.data.waitlist.length, 2);
  assert.equal(queue.body.data.waitlist[0].attendee._id, attendee.id);
  assert.equal(queue.body.data.waitlist[1].attendee._id, secondAttendee.user.id);
  assert.equal(await models.WaitlistEntry.countDocuments({ event: event._id, status: 'waiting' }), 2);
});
