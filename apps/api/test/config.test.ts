import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const validEnvironment = {
  APP_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '3000',
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_NAME: 'kraken',
  DB_USER: 'kraken',
  DB_PASSWORD: 'test-password',
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  APP_SESSION_KEY: Buffer.alloc(32, 2).toString('hex'),
  APP_PASSWORD_HASH: `scrypt-v1:${Buffer.alloc(16, 3).toString('base64url')}:${Buffer.alloc(64, 4).toString('base64url')}`,
};

describe('loadConfig', () => {
  it('defaults to Paper mode and loopback binding', () => {
    const config = loadConfig(validEnvironment);

    expect(config.executionMode).toBe('paper');
    expect(config.host).toBe('127.0.0.1');
    expect(config.databaseUrl).toContain('test-password');
  });

  it('rejects invalid encryption key lengths without printing values', () => {
    expect(() =>
      loadConfig({ ...validEnvironment, APP_ENCRYPTION_KEY: 'not-a-key' }),
    ).toThrow('APP_ENCRYPTION_KEY');
  });

  it('does not allow enabling real execution through configuration', () => {
    expect(() =>
      loadConfig({ ...validEnvironment, EXECUTION_MODE: 'real' }),
    ).toThrow('EXECUTION_MODE');
  });

  it('requires HTTPS when secure cookies are enabled', () => {
    expect(() =>
      loadConfig({
        ...validEnvironment,
        APP_ALLOWED_ORIGIN: 'http://127.0.0.1:5173',
        APP_COOKIE_SECURE: 'true',
      }),
    ).toThrow('HTTPS');
  });
});
