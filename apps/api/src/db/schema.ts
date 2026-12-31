import { pgEnum, pgTable, text, timestamp, customType } from 'drizzle-orm/pg-core';
import { secretNames } from '@kraken/shared';

const secretNameEnum = pgEnum('secret_name', secretNames);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const storedSecrets = pgTable('stored_secrets', {
  name: secretNameEnum('name').primaryKey(),
  ciphertext: bytea('ciphertext').notNull(),
  iv: bytea('iv').notNull(),
  authTag: bytea('auth_tag').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
