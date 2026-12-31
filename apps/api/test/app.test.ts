import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { GeminiAnalysisError } from '../src/analysis/gemini.js';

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
      newsFeedRepository: {
        list: vi.fn().mockResolvedValue([]),
        replace: vi.fn().mockResolvedValue(undefined),
      },
      checkGeminiConnection: async () => {},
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
      newsFeedRepository: {
        list: vi.fn().mockResolvedValue([]),
        replace: vi.fn().mockResolvedValue(undefined),
      },
      checkGeminiConnection: async () => {},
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

  it('protects the Gemini connection test and returns only sanitized outcomes', async () => {
    const config = loadConfig({
      APP_ENV: 'test',
      DB_PASSWORD: 'test-db-password',
      APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      APP_SESSION_KEY: Buffer.alloc(32, 2).toString('hex'),
      APP_PASSWORD_HASH: passwordHash,
    });
    let geminiError: unknown;
    const checkGeminiConnection = vi.fn(async () => {
      if (geminiError instanceof Error) {
        throw geminiError;
      }
    });
    const app = await createApp({
      config,
      checkDatabase: async () => {},
      secretRepository: {
        save: vi.fn().mockResolvedValue(undefined),
        statuses: vi.fn().mockResolvedValue([]),
      },
      newsFeedRepository: {
        list: vi.fn().mockResolvedValue([]),
        replace: vi.fn().mockResolvedValue(undefined),
      },
      checkGeminiConnection,
    });

    try {
      const unauthorized = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: config.allowedOrigin },
        payload: { model: 'gemini-test-model' },
      });
      expect(unauthorized.statusCode).toBe(401);
      expect(checkGeminiConnection).not.toHaveBeenCalled();

      const login = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: config.allowedOrigin },
        payload: { password },
      });
      const setCookie = login.headers['set-cookie'];
      const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(';')[0];
      expect(cookie).toBeDefined();

      const connected = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: { model: 'gemini-test-model' },
      });
      expect(connected.statusCode).toBe(200);
      expect(connected.json()).toEqual({ status: 'connected', model: 'gemini-test-model' });
      expect(checkGeminiConnection).toHaveBeenCalledWith('gemini-test-model');

      geminiError = new GeminiAnalysisError('missing_api_key');
      const missingKey = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: { model: 'gemini-test-model' },
      });
      expect(missingKey.statusCode).toBe(424);
      expect(missingKey.json()).toEqual({ error: 'missing_api_key' });
      expect(missingKey.body).not.toContain('secret');

      const invalidOrigin = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: 'https://attacker.invalid', cookie: cookie ?? '' },
        payload: { model: 'gemini-test-model' },
      });
      expect(invalidOrigin.statusCode).toBe(403);

      geminiError = undefined;
      const lastAllowed = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: { model: 'gemini-test-model' },
      });
      expect(lastAllowed.statusCode).toBe(200);

      const rateLimited = await app.inject({
        method: 'POST',
        url: '/api/gemini/test',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: { model: 'gemini-test-model' },
      });
      expect(rateLimited.statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });

  it('protects RSS feed configuration and rejects unsafe feeds before persistence', async () => {
    const config = loadConfig({
      APP_ENV: 'test',
      DB_PASSWORD: 'test-db-password',
      APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      APP_SESSION_KEY: Buffer.alloc(32, 2).toString('hex'),
      APP_PASSWORD_HASH: passwordHash,
    });
    const list = vi.fn().mockResolvedValue([
      { id: 'source-one', url: 'https://feed.example/rss.xml' },
    ]);
    const replace = vi.fn().mockResolvedValue(undefined);
    const app = await createApp({
      config,
      checkDatabase: async () => {},
      secretRepository: {
        save: vi.fn().mockResolvedValue(undefined),
        statuses: vi.fn().mockResolvedValue([]),
      },
      newsFeedRepository: { list, replace },
      checkGeminiConnection: async () => {},
    });

    try {
      const unauthorized = await app.inject({ method: 'GET', url: '/api/news/feeds' });
      expect(unauthorized.statusCode).toBe(401);

      const login = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: config.allowedOrigin },
        payload: { password },
      });
      const setCookie = login.headers['set-cookie'];
      const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(';')[0];
      expect(cookie).toBeDefined();

      const configured = await app.inject({
        method: 'GET',
        url: '/api/news/feeds',
        headers: { cookie: cookie ?? '' },
      });
      expect(configured.statusCode).toBe(200);
      expect(configured.json()).toEqual({
        feeds: [{ id: 'source-one', url: 'https://feed.example/rss.xml' }],
      });

      const unsafe = await app.inject({
        method: 'PUT',
        url: '/api/news/feeds',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: {
          feeds: [{ id: 'private-feed', url: 'https://127.0.0.1/rss.xml?api_key=hidden' }],
        },
      });
      expect(unsafe.statusCode).toBe(400);
      expect(unsafe.body).not.toContain('hidden');
      expect(replace).not.toHaveBeenCalled();

      const saved = await app.inject({
        method: 'PUT',
        url: '/api/news/feeds',
        headers: { origin: config.allowedOrigin, cookie: cookie ?? '' },
        payload: {
          feeds: [{ id: 'source-two', url: 'https://news.example/crypto.xml?category=markets' }],
        },
      });
      expect(saved.statusCode).toBe(204);
      expect(replace).toHaveBeenCalledWith([
        { id: 'source-two', url: 'https://news.example/crypto.xml?category=markets' },
      ]);

      const wrongOrigin = await app.inject({
        method: 'PUT',
        url: '/api/news/feeds',
        headers: { origin: 'https://attacker.invalid', cookie: cookie ?? '' },
        payload: { feeds: [] },
      });
      expect(wrongOrigin.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
