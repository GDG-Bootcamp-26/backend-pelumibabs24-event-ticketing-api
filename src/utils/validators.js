import { ApiError } from './ApiError.js';

export function requireString(value, field, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be a string.`);
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) {
    throw new ApiError(400, `${field} must be between ${min} and ${max} characters.`);
  }
  return cleaned;
}

export function requireEmail(value) {
  const email = requireString(value, 'email', { min: 5, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'A valid email address is required.');
  return email;
}

export function requirePositiveInteger(value, field, { max = 100 } = {}) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) {
    throw new ApiError(400, `${field} must be a whole number between 1 and ${max}.`);
  }
  return number;
}

export function requireNonNegativeInteger(value, field, { max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0 || number > max) {
    throw new ApiError(400, `${field} must be a non-negative whole number.`);
  }
  return number;
}

export function requireDate(value, field) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new ApiError(400, `${field} must be a valid date.`);
  return date;
}

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
