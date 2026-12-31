import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/security/password.js';

const scrypt = promisify(scryptCallback);

describe('password verification', () => {
  it('verifies a valid scrypt hash and rejects a different password', async () => {
    const salt = randomBytes(16);
    const hash = (await scrypt('correct horse battery staple', salt, 64, {
      N: 32_768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    })) as Buffer;
    const encoded = `scrypt-v1:${salt.toString('base64url')}:${hash.toString('base64url')}`;

    await expect(verifyPassword('correct horse battery staple', encoded)).resolves.toBe(true);
    await expect(verifyPassword('wrong password', encoded)).resolves.toBe(false);
  });

  it('rejects malformed password hashes', async () => {
    await expect(verifyPassword('irrelevant', 'not-a-hash')).resolves.toBe(false);
  });
});
