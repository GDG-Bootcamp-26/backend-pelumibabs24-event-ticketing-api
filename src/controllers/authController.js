import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { requireEmail, requireString } from '../utils/validators.js';
import { createAccessToken } from '../utils/tokens.js';

export async function register(req, res) {
  const name = requireString(req.body.name, 'name', { min: 2, max: 100 });
  const email = requireEmail(req.body.email);
  const password = requireString(req.body.password, 'password', { min: 10, max: 72 });
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new ApiError(400, 'Password must contain at least one lowercase letter, uppercase letter, and number.');
  }
  const exists = await User.exists({ email });
  if (exists) throw new ApiError(409, 'An account with this email already exists.');
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, passwordHash, role: 'attendee' });
  const token = createAccessToken(user);
  return res.status(201).json({ success: true, data: { user: publicUser(user), token } });
}

export async function login(req, res) {
  const email = requireEmail(req.body.email);
  const password = requireString(req.body.password, 'password', { min: 1, max: 72 });
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!valid) throw new ApiError(401, 'Email or password is incorrect.');
  const token = createAccessToken(user);
  return res.json({ success: true, data: { user: publicUser(user), token } });
}

export async function me(req, res) {
  return res.json({ success: true, data: { user: publicUser(req.user) } });
}

function publicUser(user) {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
}
