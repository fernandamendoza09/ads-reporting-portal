'use server';
import {randomBytes} from 'node:crypto';
import {redirect} from 'next/navigation';
import {authenticate, clearSession, identity, hashPassword} from '../lib/auth';
import db from '../lib/db.mjs';

export async function login(form) {
  const valid = await authenticate(String(form.get('email') ?? '').trim().toLowerCase(), String(form.get('password') ?? ''));
  redirect(valid ? '/' : '/?login=failed');
}
export async function logout() {
  await clearSession();
  redirect('/');
}
export async function updateAdmin(form) {
  if (!(await identity())?.admin || !process.env.DATABASE_URL) throw new Error('Access denied');
  const get = (key) => String(form.get(key) ?? '').trim();
  const action = get('action');
  const release = get('release');
  const email = get('email').toLowerCase();
  if (action === 'release' && get('artist') && get('title')) {
    await db.query('INSERT INTO releases (artist,title) VALUES ($1,$2)', [get('artist').slice(0, 160), get('title').slice(0, 160)]);
  }
  if (action === 'edit-release' && /^\d+$/.test(release) && get('artist') && get('title')) {
    await db.query('UPDATE releases SET artist=$1,title=$2 WHERE id=$3', [get('artist').slice(0, 160), get('title').slice(0, 160), release]);
  }
  if (action === 'campaign' && (!release || /^\d+$/.test(release))) {
    const [platform, account, campaign] = get('campaign').split(':');
    await db.query('UPDATE campaigns SET release_id=$1 WHERE platform=$2 AND account_id=$3 AND id=$4',
      [release || null, platform, account, campaign]);
  }
  if (action === 'client' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const password = String(form.get('password') ?? '');
    if (password.length < 12 || password.length > 256) throw new Error('Use a password between 12 and 256 characters');
    await db.query('INSERT INTO clients VALUES ($1,$2) ON CONFLICT (email) DO UPDATE SET password_hash=excluded.password_hash',
      [email, await hashPassword(password)]);
  }
  if (action === 'grant' && /^\d+$/.test(release)) {
    await db.query('INSERT INTO release_access VALUES ($1,$2) ON CONFLICT DO NOTHING', [email, release]);
  }
  if (action === 'revoke' && /^\d+$/.test(release)) {
    await db.query('DELETE FROM release_access WHERE email=$1 AND release_id=$2', [email, release]);
  }
  redirect('/admin');
}

export async function changeLink(form) {
  if (!(await identity())?.admin) throw new Error('Access denied');
  const id = String(form.get('release'));
  const action = form.get('operation');
  if (!/^[1-9]\d{0,17}$/.test(id) || !['enable','disable'].includes(action)) throw new Error('Invalid request');
  if (action === 'enable') {
    await db.query(`INSERT INTO report_links(release_id,token) SELECT id,$2 FROM releases WHERE id=$1
      ON CONFLICT (release_id) DO UPDATE SET token=excluded.token WHERE report_links.token IS NULL`,
      [id,randomBytes(24).toString('hex')]);
  } else {
    await db.query('UPDATE report_links SET token=NULL WHERE release_id=$1 AND token=$2',[id,form.get('token')]);
  }
  redirect('/report/' + id);
}

export async function savePublicViews(form) {
  if (!(await identity())?.admin) throw new Error('Access denied');
  const id = String(form.get('release'));
  const account = String(form.get('account'));
  const campaign = String(form.get('campaign'));
  if (!/^[1-9]\d{0,17}$/.test(id) || !/^\d+$/.test(account) || !/^\d+$/.test(campaign)) throw new Error('Invalid campaign');
  const changes = [];
  for (const [day,value] of form) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (value !== '' && !/^\d{1,12}$/.test(value)) throw new Error('Invalid count');
    if (value !== form.get('original-'+day)) changes.push({day, n:value === '' ? null : Number(value)});
  }
  if (changes.length) {
    const result = await db.query(`WITH eligible AS (
        SELECT d.platform,d.account_id,d.campaign_id,d.day,x.n
        FROM jsonb_to_recordset($4::jsonb) AS x(day date,n bigint)
        JOIN daily_performance d ON d.day=x.day
        JOIN campaigns c ON (c.platform,c.account_id,c.id)=(d.platform,d.account_id,d.campaign_id)
        WHERE c.release_id=$1 AND c.platform='google' AND c.account_id=$2 AND c.id=$3
          AND c.objective IN ('VIDEO','DEMAND_GEN')
      )
      INSERT INTO youtube_public_daily(platform,account_id,campaign_id,day,public_views)
      SELECT * FROM eligible WHERE (SELECT count(*) FROM eligible)=$5
      ON CONFLICT (platform,account_id,campaign_id,day) DO UPDATE SET public_views=excluded.public_views`,
      [id,account,campaign,JSON.stringify(changes),changes.length]);
    if (result.rowCount !== changes.length) throw new Error('Campaign changed. Refresh the report.');
  }
  redirect('/report/'+id);
}
