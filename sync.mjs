import {setTimeout as delay} from 'node:timers/promises';
import db from '../lib/db.mjs';

const {DATABASE_URL, META_ACCESS_TOKEN, META_API_VERSION, META_AD_ACCOUNT_IDS} = process.env;
const ids = [...new Set((META_AD_ACCOUNT_IDS ?? '').split(',').map(id => id.trim().replace(/^act_/, '')).filter(Boolean))];
if (!DATABASE_URL || !META_ACCESS_TOKEN || !/^v\d+\.\d+$/.test(META_API_VERSION ?? '') ||
    !ids.length || ids.some(id => !/^\d+$/.test(id))) {
  throw new Error('Configure DATABASE_URL, META_ACCESS_TOKEN, META_API_VERSION and META_AD_ACCOUNT_IDS.');
}
const days = Number(process.env.META_LOOKBACK_DAYS || '7');
if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('META_LOOKBACK_DAYS must be between 1 and 90.');
const root = 'https://graph.facebook.com/' + META_API_VERSION;
async function request(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let result;
    try {
      const response = await fetch(url, {
        headers: {Authorization: 'Bearer ' + META_ACCESS_TOKEN},
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      });
      result = await response.json();
      if (response.ok && !result.error) return result;
      const retryable = response.status >= 500 || response.status === 429 ||
        result.error?.is_transient || [4,17,32,613].includes(result.error?.code);
      if (!retryable) throw new Error('Meta rejected the request (HTTP ' + response.status + ', code ' + Number(result.error?.code || 0) + ').');
    } catch (error) {
      if (error.message.startsWith('Meta rejected')) throw error;
    }
    if (attempt < 2) await delay(1000 * 2 ** attempt);
  }
  throw new Error('Meta request failed after three attempts.');
}
function range(timezone) {
  const local = new Intl.DateTimeFormat('sv-SE', {timeZone: timezone, year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const day = new Date(local + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - 1);
  const until = day.toISOString().slice(0,10);
  day.setUTCDate(day.getUTCDate() - days + 1);
  return {since: day.toISOString().slice(0,10), until};
}
async function sync(id) {
  const client = await db.connect();
  let locked = false;
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock(hashtextextended('meta:' || $1,0)) AS locked", [id]);
    locked = lock.rows[0].locked;
    if (!locked) return;
    const base = root + '/act_' + id;
    const account = await request(base + '?fields=name,currency,timezone_name');
    if (!account.name || !/^[A-Z]{3}$/.test(account.currency ?? '') || !account.timezone_name) {
      throw new Error('Meta did not return account name, currency, and time zone.');
    }
    const window = range(account.timezone_name);
    const params = new URLSearchParams({
      level: 'campaign', time_increment: '1', time_range: JSON.stringify(window), limit: '250',
      fields: 'campaign_id,campaign_name,date_start,spend,impressions,inline_link_clicks,actions',
      action_report_time: 'impression', use_unified_attribution_setting: 'true',
    });
    const rows = [];
    const cursors = new Set();
    while (true) {
      const page = await request(base + '/insights?' + params);
      if (!Array.isArray(page.data)) throw new Error('Meta did not return an insights data array.');
      rows.push(...page.data);
      if (!page.paging?.next) break;
      const cursor = page.paging.cursors?.after;
      if (!cursor || cursors.has(cursor)) throw new Error('Invalid Meta pagination cursor.');
      cursors.add(cursor);
      params.set('after', cursor);
    }
    await client.query('BEGIN');
    await client.query(`INSERT INTO accounts (id,name,currency,timezone) VALUES ($1,$2,$3,$4)
      ON CONFLICT (platform,id) DO UPDATE SET name=excluded.name,currency=excluded.currency,timezone=excluded.timezone`,
      [id,account.name,account.currency,account.timezone_name]);
    const campaigns = new Map(rows.map(row => [row.campaign_id,{id:row.campaign_id,name:row.campaign_name}]));
    await client.query(`INSERT INTO campaigns (platform,account_id,id,name)
      SELECT 'meta',$1,id,name FROM jsonb_to_recordset($2) AS x(id text,name text)
      ON CONFLICT (platform,account_id,id) DO UPDATE SET name=excluded.name`,
      [id,JSON.stringify([...campaigns.values()])]);
    await client.query("DELETE FROM daily_performance WHERE platform='meta' AND account_id=$1 AND day BETWEEN $2 AND $3", [id,window.since,window.until]);
    const metrics = rows.map(row => ({
      campaign_id: row.campaign_id, day: row.date_start, spend: row.spend, impressions: row.impressions,
      clicks: row.inline_link_clicks ?? '0',
      lpv: row.actions?.find(action => action.action_type === 'landing_page_view')?.value ?? null,
    }));
    await client.query(`INSERT INTO daily_performance (platform,account_id,campaign_id,day,spend,impressions,clicks,lpv)
      SELECT 'meta',$1,campaign_id,day,spend,impressions,clicks,lpv FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,spend numeric,impressions bigint,clicks bigint,lpv bigint)`, [id,JSON.stringify(metrics)]);
    await client.query("UPDATE accounts SET last_success=now(),sync_status='Updated' WHERE platform='meta' AND id=$1",[id]);
    await client.query('COMMIT');
    console.log('Meta account ' + id + ' updated (' + rows.length + ' daily rows).');
  } catch (error) {
    await client.query('ROLLBACK');
    await client.query("UPDATE accounts SET sync_status='Sync failed' WHERE platform='meta' AND id=$1",[id]);
    throw error;
  } finally {
    try {
      if (locked) await client.query("SELECT pg_advisory_unlock(hashtextextended('meta:' || $1,0))",[id]);
      client.release();
    } catch (error) {
      client.release(error);
    }
  }
}
try {
  for (const id of ids) {
    try {
      await sync(id);
    } catch (error) {
      console.error('Meta account ' + id + ': ' + (error.code ? 'database error ' + error.code : error.message));
      process.exitCode = 1;
    }
  }
} finally {
  await db.end();
}
