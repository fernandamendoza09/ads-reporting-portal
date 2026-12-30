import {readFile} from 'node:fs/promises';
import db from '../lib/db.mjs';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
try {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  const initial = /^([1-9]\d{0,17}):([a-f0-9]{48})$/.exec(process.env.INITIAL_REPORT_LINK || '');
  if (initial) {
    await db.query(`INSERT INTO report_links(release_id,token)
      SELECT id,$2 FROM releases WHERE id=$1 ON CONFLICT (release_id) DO NOTHING`, initial.slice(1));
  }
} finally {
  await db.end();
}
