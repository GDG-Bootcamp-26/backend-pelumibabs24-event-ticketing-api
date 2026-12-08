import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.AUTH_SECRET = 'test_auth_secret_with_more_than_32_characters_123';
process.env.TICKET_TOKEN_SECRET = 'test_ticket_secret_with_more_than_32_characters_456';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test_event_ticketing';

const { createApp } = await import('../src/app.js');
const app = createApp();

test('health endpoint reports service status', async () => {
  const response = await request(app).get('/health').expect(200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.status, 'ok');
});

test('API documentation is exposed as JSON', async () => {
  const response = await request(app).get('/api-docs.json').expect(200);
  assert.equal(response.body.openapi, '3.0.3');
  assert.ok(response.body.paths['/auth/register']);
});

test('unknown routes return a consistent 404 response', async () => {
  const response = await request(app).get('/does-not-exist').expect(404);
  assert.equal(response.body.success, false);
  assert.match(response.body.error.message, /Route not found/);
});

test('registration validates password strength before database access', async () => {
  const response = await request(app).post('/api/auth/register').send({
    name: 'Example User', email: 'user@example.com', password: 'weak'
  }).expect(400);
  assert.match(response.body.error.message, /between 10 and 72/);
});

test('authentication requests are rate limited before database access', async () => {
  // The earlier registration-validation test already used one request from this shared limiter.
  for (let attempt = 0; attempt < 9; attempt += 1) {
    await request(app).post('/api/auth/login').send({ email: 'invalid', password: 'x' }).expect(400);
  }
  const response = await request(app).post('/api/auth/login').send({ email: 'invalid', password: 'x' }).expect(429);
  assert.match(response.body.error.message, /Too many requests/);
});
