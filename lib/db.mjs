import pg from 'pg';

const db = globalThis.adsReportDatabase ?? new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});
if (!globalThis.adsReportDatabase) {
  db.on('error', (error) => {
    console.error('Idle database connection error:', error.code || 'unknown');
  });
  globalThis.adsReportDatabase = db;
}
export default db;
