import '../src/config/env.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../src/models/User.js';
import { env } from '../src/config/env.js';

const name = process.env.ORGANIZER_NAME?.trim();
const email = process.env.ORGANIZER_EMAIL?.trim().toLowerCase();
const password = process.env.ORGANIZER_PASSWORD;

if (!name || !email || !password) {
  console.error('Set ORGANIZER_NAME, ORGANIZER_EMAIL, and ORGANIZER_PASSWORD in your shell before running this command.');
  process.exit(1);
}
if (password.length < 10 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
  console.error('ORGANIZER_PASSWORD must be at least 10 characters and include lowercase, uppercase, and numeric characters.');
  process.exit(1);
}

try {
  await mongoose.connect(env.mongoUri);
  await User.init();
  if (await User.exists({ role: 'organizer' })) throw new Error('An organizer account already exists. Organizer provisioning is one-time only.');
  const passwordHash = await bcrypt.hash(password, 12);
  const organizer = await User.create({ name, email, passwordHash, role: 'organizer' });
  console.log(`Organizer account created: ${organizer.email}`);
} catch (error) {
  console.error(`Organizer provisioning failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
