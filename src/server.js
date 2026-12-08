import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { BookingIdempotency } from './models/BookingIdempotency.js';

try {
  await connectDatabase();
  // Ensure the attendee/key uniqueness constraint exists before accepting booking traffic.
  await BookingIdempotency.init();
  const app = createApp();
  app.listen(env.port, () => console.log(`Event Ticketing API listening on port ${env.port}`));
} catch (error) {
  console.error('Unable to start the API:', error.message);
  process.exitCode = 1;
}
