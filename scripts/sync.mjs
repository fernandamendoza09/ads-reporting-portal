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
async function fetchAll(url, params) {
  const out = [];
  const seen = new Set();
  while (true) {
    const page = await request(url + '?' + params);
    if (!Array.isArray(page.data)) throw new Error('Meta did not return a data array.');
    out.push(...page.data);
    const cursor = page.paging?.next && page.paging.cursors?.after;
    if (!cursor || seen.has(cursor)) return out;
    seen.add(cursor);
    params.set('after', cursor);
  }
}
const actionValue = (list, types) => {
  for (const type of types) {
    const hit = list?.find(a => a.action_type === type);
    if (hit) return hit.value;
  }
  return null;
};
const CONVERSION_ACTIONS = ['omni_purchase', 'purchase', 'lead', 'omni_complete_registration'];
const PURCHASE_ACTIONS = ['omni_purchase', 'purchase'];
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
      fields: 'campaign_id,campaign_name,date_start,spend,impressions,reach,inline_link_clicks,actions,action_values',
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
    const objectives = new Map((await fetchAll(base + '/campaigns', new URLSearchParams({fields: 'id,objective', limit: '500'})))
      .map(c => [c.id, c.objective ?? null]));
    const adMeta = await fetchAll(base + '/ads', new URLSearchParams({fields: 'id,name,campaign_id,creative.thumbnail_width(640).thumbnail_height(640){thumbnail_url,image_url,object_type}', limit: '250'}));
    const adRows = await fetchAll(base + '/insights', new URLSearchParams({
      level: 'ad', time_increment: '1', time_range: JSON.stringify(window), limit: '250',
      fields: 'ad_id,ad_name,campaign_id,date_start,spend,impressions,inline_link_clicks,actions,action_values',
      action_report_time: 'impression', use_unified_attribution_setting: 'true'}));
    const platformRows = await fetchAll(base + '/insights', new URLSearchParams({
      level: 'campaign', time_increment: '1', time_range: JSON.stringify(window), limit: '250', breakdowns: 'publisher_platform',
      fields: 'campaign_id,date_start,spend,impressions,inline_link_clicks',
      action_report_time: 'impression', use_unified_attribution_setting: 'true'}));
    const demoRows = await fetchAll(base + '/insights', new URLSearchParams({
      level: 'campaign', time_increment: '1', time_range: JSON.stringify(window), limit: '500', breakdowns: 'age,gender',
      fields: 'campaign_id,date_start,spend,impressions,inline_link_clicks',
      action_report_time: 'impression', use_unified_attribution_setting: 'true'}));
    await client.query('BEGIN');
    await client.query(`INSERT INTO accounts (id,name,currency,timezone) VALUES ($1,$2,$3,$4)
      ON CONFLICT (platform,id) DO UPDATE SET name=excluded.name,currency=excluded.currency,timezone=excluded.timezone`,
      [id,account.name,account.currency,account.timezone_name]);
    const campaigns = new Map(rows.map(row => [row.campaign_id,{id:row.campaign_id,name:row.campaign_name,objective:objectives.get(row.campaign_id) ?? null}]));
    await client.query(`INSERT INTO campaigns (platform,account_id,id,name,objective)
      SELECT 'meta',$1,id,name,objective FROM jsonb_to_recordset($2) AS x(id text,name text,objective text)
      ON CONFLICT (platform,account_id,id) DO UPDATE SET name=excluded.name,objective=excluded.objective`,
      [id,JSON.stringify([...campaigns.values()])]);
    await client.query("DELETE FROM daily_performance WHERE platform='meta' AND account_id=$1 AND day BETWEEN $2 AND $3", [id,window.since,window.until]);
    const metrics = rows.map(row => ({
      campaign_id: row.campaign_id, day: row.date_start, spend: row.spend, impressions: row.impressions,
      clicks: row.inline_link_clicks ?? '0',
      lpv: row.actions?.find(action => action.action_type === 'landing_page_view')?.value ?? null,
      reach: row.reach ?? null,
      conversions: actionValue(row.actions, CONVERSION_ACTIONS),
      revenue: actionValue(row.action_values, PURCHASE_ACTIONS),
    }));
    await client.query(`INSERT INTO daily_performance (platform,account_id,campaign_id,day,spend,impressions,clicks,lpv,reach,conversions,revenue)
      SELECT 'meta',$1,campaign_id,day,spend,impressions,clicks,lpv,reach,conversions,revenue FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,spend numeric,impressions bigint,clicks bigint,lpv bigint,reach bigint,conversions bigint,revenue numeric)`, [id,JSON.stringify(metrics)]);
    // Creatives: refresh ad metadata, then replace the window's daily ad rows.
    const ads = new Map(adRows.map(r => [r.ad_id, {id: r.ad_id, campaign_id: r.campaign_id, name: r.ad_name, thumbnail_url: null, format: null}]));
    for (const ad of adMeta) {
      const found = ads.get(ad.id);
      if (!found) continue;
      found.thumbnail_url = ad.creative?.image_url || ad.creative?.thumbnail_url || null;
      found.format = ad.creative?.object_type ?? null;
    }
    await client.query(`INSERT INTO ads (platform,account_id,id,campaign_id,name,thumbnail_url,format)
      SELECT 'meta',$1,id,campaign_id,name,thumbnail_url,format FROM jsonb_to_recordset($2)
      AS x(id text,campaign_id text,name text,thumbnail_url text,format text)
      ON CONFLICT (platform,account_id,id) DO UPDATE SET campaign_id=excluded.campaign_id,name=excluded.name,
        thumbnail_url=COALESCE(excluded.thumbnail_url,ads.thumbnail_url),format=COALESCE(excluded.format,ads.format)`,
      [id,JSON.stringify([...ads.values()])]);
    await client.query("DELETE FROM ad_daily WHERE platform='meta' AND account_id=$1 AND day BETWEEN $2 AND $3", [id,window.since,window.until]);
    await client.query(`INSERT INTO ad_daily (platform,account_id,ad_id,campaign_id,day,spend,impressions,clicks,lpv,conversions,revenue)
      SELECT 'meta',$1,ad_id,campaign_id,day,spend,impressions,clicks,lpv,conversions,revenue FROM jsonb_to_recordset($2)
      AS x(ad_id text,campaign_id text,day date,spend numeric,impressions bigint,clicks bigint,lpv bigint,conversions bigint,revenue numeric)`,
      [id,JSON.stringify(adRows.map(r => ({ad_id: r.ad_id, campaign_id: r.campaign_id, day: r.date_start, spend: r.spend,
        impressions: r.impressions, clicks: r.inline_link_clicks ?? '0',
        lpv: actionValue(r.actions, ['landing_page_view']), conversions: actionValue(r.actions, CONVERSION_ACTIONS),
        revenue: actionValue(r.action_values, PURCHASE_ACTIONS)})))]);
    await client.query("DELETE FROM platform_daily WHERE platform='meta' AND account_id=$1 AND day BETWEEN $2 AND $3", [id,window.since,window.until]);
    await client.query(`INSERT INTO platform_daily (platform,account_id,campaign_id,day,publisher,spend,impressions,clicks)
      SELECT 'meta',$1,campaign_id,day,publisher,spend,impressions,clicks FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,publisher text,spend numeric,impressions bigint,clicks bigint)
      ON CONFLICT DO NOTHING`,
      [id,JSON.stringify(platformRows.map(r => ({campaign_id: r.campaign_id, day: r.date_start, publisher: r.publisher_platform,
        spend: r.spend, impressions: r.impressions, clicks: r.inline_link_clicks ?? '0'})))]);
    await client.query("DELETE FROM demographic_daily WHERE platform='meta' AND account_id=$1 AND day BETWEEN $2 AND $3", [id,window.since,window.until]);
    await client.query(`INSERT INTO demographic_daily (platform,account_id,campaign_id,day,age,gender,spend,impressions,clicks)
      SELECT 'meta',$1,campaign_id,day,age,gender,spend,impressions,clicks FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,age text,gender text,spend numeric,impressions bigint,clicks bigint)
      ON CONFLICT DO NOTHING`,
      [id,JSON.stringify(demoRows.map(r => ({campaign_id: r.campaign_id, day: r.date_start, age: r.age, gender: r.gender,
        spend: r.spend, impressions: r.impressions, clicks: r.inline_link_clicks ?? '0'})))]);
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
