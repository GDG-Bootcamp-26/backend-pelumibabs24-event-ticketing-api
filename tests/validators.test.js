import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/utils/ApiError.js';
import { requireEmail, requireString, requirePositiveInteger, requireNonNegativeInteger, requireDate, escapeRegex } from '../src/utils/validators.js';

test('email validation trims and normalizes case', () => {
  assert.equal(requireEmail('  USER@Example.com  '), 'user@example.com');
});

test('email validation rejects malformed values', () => {
  assert.throws(() => requireEmail('not-an-email'), ApiError);
});

test('string validation trims accepted input and rejects oversized values', () => {
  assert.equal(requireString('  Event name  ', 'title'), 'Event name');
  assert.throws(() => requireString('x'.repeat(201), 'title'), ApiError);
});

test('quantity validation accepts positive whole numbers only', () => {
  assert.equal(requirePositiveInteger('3', 'quantity'), 3);
  assert.throws(() => requirePositiveInteger(0, 'quantity'), ApiError);
  assert.throws(() => requirePositiveInteger(1.5, 'quantity'), ApiError);
});

test('price validation accepts zero but rejects negative values', () => {
  assert.equal(requireNonNegativeInteger(0, 'priceCents'), 0);
  assert.throws(() => requireNonNegativeInteger(-1, 'priceCents'), ApiError);
});

test('date validation rejects invalid dates', () => {
  assert.equal(requireDate('2027-01-01', 'date').toISOString(), '2027-01-01T00:00:00.000Z');
  assert.throws(() => requireDate('not-a-date', 'date'), ApiError);
});

test('regex escaping keeps search terms literal', () => {
  assert.equal(escapeRegex('a+b?'), 'a\\+b\\?');
});
