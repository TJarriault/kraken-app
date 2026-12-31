import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.ts';
import { createDatabase } from './connection.ts';
import { migrateDatabase } from './migrate.ts';

loadDotenv({ path: resolve(fileURLToPath(new URL('../../../.env', import.meta.url))) });

const config = loadConfig();
const { db, pool } = createDatabase(config);

try {
  await migrateDatabase(db);
  console.info('Database migrations applied.');
} finally {
  await pool.end();
}
