import { eq } from 'drizzle-orm';
import type { SecretName, SecretStatus } from '@kraken/shared';
import { secretNames } from '@kraken/shared';
import type { AppConfig } from '../config.ts';
import type { createDatabase } from '../db/connection.ts';
import { storedSecrets } from '../db/schema.ts';
import { decryptSecret, encryptSecret } from './secrets.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export class SecretRepository {
  private readonly db: Database;
  private readonly encryptionKey: AppConfig['encryptionKey'];

  constructor(db: Database, encryptionKey: AppConfig['encryptionKey']) {
    this.db = db;
    this.encryptionKey = encryptionKey;
  }

  async save(name: SecretName, value: string): Promise<void> {
    const encrypted = encryptSecret(value, this.encryptionKey);
    await this.db
      .insert(storedSecrets)
      .values({ name, ...encrypted, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: storedSecrets.name,
        set: { ...encrypted, updatedAt: new Date() },
      });
  }

  async get(name: SecretName): Promise<string | undefined> {
    const [record] = await this.db
      .select({
        ciphertext: storedSecrets.ciphertext,
        iv: storedSecrets.iv,
        authTag: storedSecrets.authTag,
      })
      .from(storedSecrets)
      .where(eq(storedSecrets.name, name))
      .limit(1);

    return record === undefined ? undefined : decryptSecret(record, this.encryptionKey);
  }

  async statuses(): Promise<SecretStatus[]> {
    const records = await this.db.select({ name: storedSecrets.name }).from(storedSecrets);
    const configuredNames = new Set(records.map((record) => record.name));

    return secretNames.map((name) => ({ name, configured: configuredNames.has(name) }));
  }
}
