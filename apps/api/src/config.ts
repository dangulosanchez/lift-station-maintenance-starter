import { z } from 'zod';

const schema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//, 'Set MONGODB_URI to a MongoDB connection URI.'),
  ADMIN_ORIGIN: z.url().default('http://localhost:5181'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export function readConfig() {
  const env = schema.parse(process.env);
  const origin = new URL(env.ADMIN_ORIGIN);
  const production = env.NODE_ENV === 'production';
  if (!['http:', 'https:'].includes(origin.protocol) || env.ADMIN_ORIGIN !== origin.origin) {
    throw new Error('ADMIN_ORIGIN must be an HTTP(S) origin without a path or trailing slash.');
  }
  if (production && origin.protocol !== 'https:') {
    throw new Error('ADMIN_ORIGIN must use HTTPS in production.');
  }
  return {
    mongoUri: env.MONGODB_URI,
    adminOrigin: origin.origin,
    port: env.PORT,
    host: env.HOST,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    secureCookies: production,
  };
}
