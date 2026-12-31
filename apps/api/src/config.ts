import { Buffer } from 'node:buffer';
import { z } from 'zod';

const passwordHashPattern = /^scrypt-v1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$/;

const environmentSchema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65_535).default(5432),
  DB_NAME: z.string().min(1).default('kraken'),
  DB_USER: z.string().min(1).default('kraken'),
  DB_PASSWORD: z.string().min(1),
  APP_ENCRYPTION_KEY: z.string().min(1),
  APP_SESSION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/),
  APP_PASSWORD_HASH: z.string().regex(passwordHashPattern),
  APP_ALLOWED_ORIGIN: z.string().url().default('http://127.0.0.1:5173'),
  APP_COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
  EXECUTION_MODE: z.literal('paper').default('paper'),
});

export interface AppConfig {
  environment: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  encryptionKey: Buffer;
  sessionKey: Buffer;
  passwordHash: string;
  allowedOrigin: string;
  cookieSecure: boolean;
  executionMode: 'paper';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = environmentSchema.safeParse(env);
  if (!parsed.success) {
    const invalidKeys = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Invalid application configuration: ${invalidKeys.join(', ')}`);
  }

  const encryptionKey = Buffer.from(parsed.data.APP_ENCRYPTION_KEY, 'base64');
  if (
    encryptionKey.length !== 32 ||
    encryptionKey.toString('base64') !== parsed.data.APP_ENCRYPTION_KEY
  ) {
    throw new Error('APP_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key');
  }

  const origin = new URL(parsed.data.APP_ALLOWED_ORIGIN);
  if (origin.protocol !== 'http:' && origin.protocol !== 'https:') {
    throw new Error('APP_ALLOWED_ORIGIN must use HTTP or HTTPS');
  }
  if (parsed.data.APP_COOKIE_SECURE === 'true' && origin.protocol !== 'https:') {
    throw new Error('Secure cookies require an HTTPS APP_ALLOWED_ORIGIN');
  }

  const databaseUrl = `postgresql://${encodeURIComponent(parsed.data.DB_USER)}:${encodeURIComponent(parsed.data.DB_PASSWORD)}@${parsed.data.DB_HOST}:${parsed.data.DB_PORT}/${encodeURIComponent(parsed.data.DB_NAME)}`;

  return {
    environment: parsed.data.APP_ENV,
    host: parsed.data.HOST,
    port: parsed.data.PORT,
    databaseUrl,
    encryptionKey,
    sessionKey: Buffer.from(parsed.data.APP_SESSION_KEY, 'hex'),
    passwordHash: parsed.data.APP_PASSWORD_HASH,
    allowedOrigin: origin.origin,
    cookieSecure: parsed.data.APP_COOKIE_SECURE === 'true',
    executionMode: parsed.data.EXECUTION_MODE,
  };
}
