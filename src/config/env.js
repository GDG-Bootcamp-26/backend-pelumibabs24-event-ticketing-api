import 'dotenv/config';

const requiredSecrets = ['AUTH_SECRET', 'TICKET_TOKEN_SECRET'];
for (const key of requiredSecrets) {
  const value = process.env[key];
  if (!value || value.length < 32 || value.startsWith('replace_') || value.startsWith('use_a_different_')) {
    throw new Error(`${key} must be set to a unique secret of at least 32 characters.`);
  }
}
if (process.env.AUTH_SECRET === process.env.TICKET_TOKEN_SECRET) {
  throw new Error('AUTH_SECRET and TICKET_TOKEN_SECRET must be different.');
}

export const env = {
  port: Number.parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/event_ticketing',
  authSecret: process.env.AUTH_SECRET,
  ticketSecret: process.env.TICKET_TOKEN_SECRET,
  authExpiresIn: process.env.AUTH_TOKEN_EXPIRES_IN ?? '2h',
  ticketExpiresIn: process.env.TICKET_TOKEN_EXPIRES_IN ?? '30d',
  corsOrigin: process.env.CORS_ORIGIN ?? '*'
};

if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
