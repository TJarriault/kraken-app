import { config as loadDotenv } from 'dotenv';
import { sql } from 'drizzle-orm';
import { resolve } from 'node:path';
import { loadConfig } from './config.js';
import { createDatabase } from './db/connection.js';
import { migrateDatabase } from './db/migrate.js';
import { createApp } from './app.js';
import { SecretRepository } from './security/secret-repository.js';

loadDotenv({ path: resolve(import.meta.dirname, '../../.env') });

async function start(): Promise<void> {
  const config = loadConfig();
  const { db, pool } = createDatabase(config);
  const app = await createApp({
    config,
    checkDatabase: async () => {
      await db.execute(sql`select 1`);
    },
    secretRepository: new SecretRepository(db, config.encryptionKey),
  });

  app.addHook('onClose', async () => {
    await pool.end();
  });

  try {
    await migrateDatabase(db);
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    await app.close();
    throw error;
  }
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown startup error';
  console.error(`Application startup failed: ${message}`);
  process.exitCode = 1;
});
