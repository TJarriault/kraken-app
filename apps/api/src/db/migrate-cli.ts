import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { createDatabase } from './connection.js';
import { migrateDatabase } from './migrate.js';

loadDotenv({ path: resolve(fileURLToPath(new URL('../../../.env', import.meta.url))) });

const config = loadConfig();
const { db, pool } = createDatabase(config);

try {
  await migrateDatabase(db);
  console.info('Database migrations applied.');
} finally {
  await pool.end();
}
