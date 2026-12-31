import { config as loadDotenv } from 'dotenv';
import { sql } from 'drizzle-orm';
import { resolve } from 'node:path';
import { loadConfig } from './config.ts';
import { createDatabase } from './db/connection.ts';
import { migrateDatabase } from './db/migrate.ts';
import { createApp } from './app.ts';
import { SecretRepository } from './security/secret-repository.ts';
import { GeminiAnalyzer } from './analysis/gemini.ts';
import { PostgresNewsFeedRepository } from './news/repository.ts';

loadDotenv({ path: resolve(import.meta.dirname, '../../.env') });

async function start(): Promise<void> {
  const config = loadConfig();
  const { db, pool } = createDatabase(config);
  const secretRepository = new SecretRepository(db, config.encryptionKey);
  const newsFeedRepository = new PostgresNewsFeedRepository(db);
  const app = await createApp({
    config,
    checkDatabase: async () => {
      await db.execute(sql`select 1`);
    },
    secretRepository,
    newsFeedRepository,
    checkGeminiConnection: async (model) => {
      const analyzer = new GeminiAnalyzer({ model, secrets: secretRepository });
      await analyzer.checkConnection();
    },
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
