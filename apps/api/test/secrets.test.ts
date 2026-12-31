import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '../src/security/secrets.js';

const key = Buffer.alloc(32, 12);

describe('secret encryption', () => {
  it('encrypts secrets with unique IVs and decrypts them', () => {
    const first = encryptSecret('api-key-for-test', key);
    const second = encryptSecret('api-key-for-test', key);

    expect(first.iv.equals(second.iv)).toBe(false);
    expect(first.ciphertext.toString('utf8')).not.toContain('api-key-for-test');
    expect(decryptSecret(first, key)).toBe('api-key-for-test');
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSecret('api-key-for-test', key);
    encrypted.ciphertext[0] = (encrypted.ciphertext[0] ?? 0) ^ 1;

    expect(() => decryptSecret(encrypted, key)).toThrow('integrity verification failed');
  });

  it('rejects empty values and invalid keys', () => {
    expect(() => encryptSecret('', key)).toThrow('between 1 and 16384 bytes');
    expect(() => encryptSecret('test', Buffer.alloc(16))).toThrow('32 bytes');
  });
});
