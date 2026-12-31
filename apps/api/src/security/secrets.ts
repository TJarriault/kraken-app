import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const algorithm = 'aes-256-gcm';
const ivLength = 12;

export interface EncryptedSecret {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
}

export function encryptSecret(value: string, key: Buffer): EncryptedSecret {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes');
  }
  if (value.trim().length === 0 || Buffer.byteLength(value, 'utf8') > 16_384) {
    throw new Error('Secret must contain between 1 and 16384 bytes');
  }

  const iv = randomBytes(ivLength);
  const cipher = createCipheriv(algorithm, key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);

  return { ciphertext, iv, authTag: cipher.getAuthTag() };
}

export function decryptSecret(secret: EncryptedSecret, key: Buffer): string {
  if (key.length !== 32 || secret.iv.length !== ivLength || secret.authTag.length !== 16) {
    throw new Error('Stored secret is invalid');
  }

  try {
    const decipher = createDecipheriv(algorithm, key, secret.iv);
    decipher.setAuthTag(secret.authTag);
    return Buffer.concat([decipher.update(secret.ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Stored secret integrity verification failed');
  }
}
