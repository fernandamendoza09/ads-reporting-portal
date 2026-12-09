import {createHmac, timingSafeEqual, randomBytes, scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import {cookies} from 'next/headers';
import db from './db.mjs';

const derive = promisify(scrypt);
const cookieName = 'report_session';
const lifetime = 8 * 60 * 60;
const sign = (value) => createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('base64url');

export function equal(a, b) {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
export async function verifyPassword(password, hash) {
  const [salt, digest] = hash.split(':');
  return equal((await derive(password, salt, 64)).toString('hex'), digest);
}
export async function identity() {
  if ((process.env.SESSION_SECRET?.length ?? 0) < 32) return null;
  const [value, signature] = (await cookies()).get(cookieName)?.value.split('.') ?? [];
  if (!value || !signature || !equal(sign(value), signature)) return null;
  try {
    const user = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (user.exp <= Date.now() || !process.env.DATABASE_URL) return null;
    const credential = user.admin && user.email === process.env.ADMIN_EMAIL?.toLowerCase()
      ? process.env.ADMIN_PASSWORD
      : user.admin ? null : (await db.query('SELECT password_hash FROM clients WHERE email=$1', [user.email])).rows[0]?.password_hash;
    return credential && equal(sign('credential:' + credential), user.credential) ? user : null;
  } catch {
    return null;
  }
}
export async function authenticate(email, password) {
  if (!process.env.DATABASE_URL || (process.env.SESSION_SECRET?.length ?? 0) < 32 || password.length > 256 || email.length > 254) return false;
  const admin = email && email === process.env.ADMIN_EMAIL?.toLowerCase();
  const credential = admin
    ? process.env.ADMIN_PASSWORD
    : (await db.query('SELECT password_hash FROM clients WHERE email=$1', [email])).rows[0]?.password_hash;
  if (!credential || (admin && credential.length < 12)) return false;
  const {rowCount} = await db.query(`INSERT INTO login_limits VALUES ($1,now(),1)
    ON CONFLICT (email) DO UPDATE SET
      window_start=CASE WHEN login_limits.window_start < now()-interval '15 minutes' THEN now() ELSE login_limits.window_start END,
      attempts=CASE WHEN login_limits.window_start < now()-interval '15 minutes' THEN 1 ELSE login_limits.attempts+1 END
    WHERE login_limits.window_start < now()-interval '15 minutes' OR login_limits.attempts < 10 RETURNING email`, [email]);
  if (!rowCount) return false;
  const valid = admin ? equal(password, credential) : await verifyPassword(password, credential);
  if (!valid) return false;
  await db.query('DELETE FROM login_limits WHERE email=$1', [email]);
  const value = Buffer.from(JSON.stringify({
    email, admin, credential: sign('credential:' + credential), exp: Date.now() + lifetime * 1000,
  })).toString('base64url');
  (await cookies()).set(cookieName, value + '.' + sign(value), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: lifetime,
  });
  return true;
}
export async function clearSession() {
  (await cookies()).delete(cookieName);
}
