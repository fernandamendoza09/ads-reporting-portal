import {readFile} from 'node:fs/promises';
import db from '../lib/db.mjs';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
try {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
} finally {
  await db.end();
}
