import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const scrypt = promisify(scryptCallback);
const password = 'local test password';
let passwordHash = '';

describe('local settings API', () => {
  beforeAll(async () => {
    const salt = randomBytes(16);
    const hash = (await scrypt(password, salt, 64, {
      N: 32_768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    })) as Buffer;
    passwordHash = `scrypt-v1:${salt.toString('base64url')}:${hash.toString('base64url')}`;
  });

  it('requires a local session and never returns stored secret values', async () => {
    const config = loadConfig({
      APP_ENV: 'test',
      DB_PASSWORD: 'test-db-password',
      APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      APP_SESSION_KEY: Buffer.alloc(32, 2).toString('hex'),
      APP_PASSWORD_HASH: passwordHash,
    });
    const save = vi.fn().mockResolvedValue(undefined);
    const statuses = vi.fn().mockResolvedValue([
      { name: 'GEMINI_API_KEY', configured: false },
      { name: 'KRAKEN_API_KEY', configured: false },
      { name: 'KRAKEN_API_SECRET', configured: false },
    ]);
    const app = await createApp({
      config,
      checkDatabase: async () => {},
      secretRepository: { save, statuses },
    });

    try {
      const unauthorized = await app.inject({ method: 'GET', url: '/api/secrets' });
      expect(unauthorized.statusCode).toBe(401);

      const login = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: config.allowedOrigin },
        payload: { password },
      });
      expect(login.statusCode).toBe(200);

      const setCookie = login.headers['set-cookie'];
      const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(';')[0];
      expect(cookie).toBeDefined();

      const saveSecret = await app.inject({
        method: 'PUT',
        url: '/api/secrets',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: { name: 'GEMINI_API_KEY', value: 'never-return-this-test-value' },
      });
      expect(saveSecret.statusCode).toBe(204);
      expect(save).toHaveBeenCalledWith('GEMINI_API_KEY', 'never-return-this-test-value');
      expect(saveSecret.body).not.toContain('never-return-this-test-value');

      const listSecrets = await app.inject({
        method: 'GET',
        url: '/api/secrets',
        headers: { cookie: cookie ?? '' },
      });
      expect(listSecrets.statusCode).toBe(200);
      expect(listSecrets.body).not.toContain('never-return-this-test-value');
      expect(listSecrets.json()).toEqual({ secrets: expect.any(Array) });
    } finally {
      await app.close();
    }
  });

  it('rejects mutations from a different origin', async () => {
    const config = loadConfig({
      APP_ENV: 'test',
      DB_PASSWORD: 'test-db-password',
      APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      APP_SESSION_KEY: Buffer.alloc(32, 2).toString('hex'),
      APP_PASSWORD_HASH: passwordHash,
    });
    const app = await createApp({
      config,
      checkDatabase: async () => {},
      secretRepository: {
        save: vi.fn().mockResolvedValue(undefined),
        statuses: vi.fn().mockResolvedValue([]),
      },
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: 'https://attacker.invalid' },
        payload: { password },
      });
      expect(response.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
