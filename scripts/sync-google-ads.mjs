import {createSign} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import db from '../lib/db.mjs';

const env = process.env;
const ids = [...new Set((env.GOOGLE_ADS_CUSTOMER_IDS || env.GOOGLE_ADS_CUSTOMER_ID || '').split(',')
  .map(id => id.trim().replace(/-/g, '')).filter(Boolean))];
const loginId = (env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '').replace(/-/g, '');
const version = env.GOOGLE_ADS_API_VERSION || 'v22';
if (!env.DATABASE_URL || !env.GOOGLE_ADS_DEVELOPER_TOKEN || !env.GOOGLE_ADS_SERVICE_ACCOUNT_JSON ||
    !ids.length || ids.some(id => !/^\d{10}$/.test(id)) || (loginId && !/^\d{10}$/.test(loginId)) || !/^v\d+$/.test(version)) {
  throw new Error('Configure DATABASE_URL, GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_SERVICE_ACCOUNT_JSON and GOOGLE_ADS_CUSTOMER_IDS (10-digit IDs).');
}
const days = Number(env.GOOGLE_ADS_LOOKBACK_DAYS || '7');
if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('GOOGLE_ADS_LOOKBACK_DAYS must be between 1 and 90.');
const key = JSON.parse(env.GOOGLE_ADS_SERVICE_ACCOUNT_JSON);
if (!key.client_email || !key.private_key) throw new Error('GOOGLE_ADS_SERVICE_ACCOUNT_JSON must contain client_email and private_key.');

const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64({alg: 'RS256', typ: 'JWT'}) + '.' + b64({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/adwords',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600});
  const jwt = unsigned + '.' + createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt}),
    signal: AbortSignal.timeout(30000), redirect: 'error'});
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error('Google rejected the service account (HTTP ' + res.status + ', ' + (body.error || 'unknown') + ').');
  return body.access_token;
}
const token = await accessToken();

function detail(result) {
  const errs = (result.error?.details ?? []).flatMap(d => d.errors ?? []);
  return errs.map(e => JSON.stringify(e.errorCode ?? {}) + ' ' + (e.message || '') +
    (e.location?.fieldPathElements ? ' @' + e.location.fieldPathElements.map(f => f.fieldName).join('.') : '')).join('; ').slice(0, 500);
}

async function query(id, gaql) {
  const url = `https://googleads.googleapis.com/${version}/customers/${id}/googleAds:search`;
  const out = [];
  let pageToken;
  do {
    let result;
    for (let attempt = 0; ; attempt++) {
      let retry = false;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {Authorization: 'Bearer ' + token, 'developer-token': env.GOOGLE_ADS_DEVELOPER_TOKEN,
            'Content-Type': 'application/json', ...(loginId && {'login-customer-id': loginId})},
                body: JSON.stringify({query: gaql, ...(pageToken && {pageToken})}),
          signal: AbortSignal.timeout(60000), redirect: 'error'});
        result = await res.json();
        if (res.ok) break;
        if (!(res.status >= 500 || res.status === 429)) {
          throw new Error('Google Ads rejected the request (HTTP ' + res.status + ', ' + (result.error?.status || 'unknown') + ': ' + (result.error?.message || '') + ')' +
            (detail(result) ? ' ' + detail(result) : '') + ' [query: ' + gaql.replace(/\s+/g, ' ').slice(0, 160) + ']');
        }
        retry = true;
      } catch (error) {
        if (error.message.startsWith('Google Ads rejected')) throw error;
        retry = true;
      }
      if (retry && attempt >= 2) throw new Error('Google Ads request failed after three attempts.');
      await delay(1000 * 2 ** attempt);
    }
    out.push(...(result.results ?? []));
    pageToken = result.nextPageToken;
  } while (pageToken);
  return out;
}

const micros = v => (Number(v ?? 0) / 1e6).toFixed(6);
const int = v => String(Math.round(Number(v ?? 0)));
function range(timezone, windowDays=days) {
  const fmt = new Intl.DateTimeFormat('sv-SE', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'});
  const day = new Date(fmt.format(new Date()) + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - 1);
  const until = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - windowDays + 1);
  return {since: day.toISOString().slice(0, 10), until};
}
const metricCols = `metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value, metrics.video_trueview_views`;

function demographicRows(rows, dimension) {
  // An empty dimension distinguishes Google's separate totals from joint Meta rows.
  return rows.map(r => {
    const criterion = r.adGroupCriterion;
    const age = criterion?.ageRange?.type || '';
    const gender = criterion?.gender?.type || '';
    const ageLabel = age === 'AGE_RANGE_65_UP' ? '65+' :
      /^AGE_RANGE_\d+_\d+$/.test(age) ? age.slice(10).replace('_','–') : 'Unknown';
    return {campaign_id:r.campaign.id, day:r.segments.date,
      age:dimension==='age' ? ageLabel : '',
      gender:dimension==='gender' ? (['MALE','FEMALE'].includes(gender) ? gender.toLowerCase() : 'unknown') : '',
      spend:micros(r.metrics.costMicros), impressions:int(r.metrics.impressions), clicks:int(r.metrics.clicks)};
  });
}

async function syncDemographics(client,id,timezone) {
  const {since,until}=range(timezone,Math.max(30,days));
  for (const [dimension,resource] of [['age','age_range'],['gender','gender']]) {
    try {
      const rows = await query(id,`SELECT campaign.id, segments.date, ad_group_criterion.${resource}.type,
        metrics.cost_micros, metrics.impressions, metrics.clicks FROM ${resource}_view
        WHERE segments.date BETWEEN '${since}' AND '${until}'`);
      const data = demographicRows(rows,dimension);
      await client.query('BEGIN');
      await client.query(`DELETE FROM demographic_daily WHERE platform='google' AND account_id=$1
        AND day BETWEEN $2 AND $3 AND ${dimension==='age' ? "gender=''" : "age=''"}`,[id,since,until]);
      const result = await client.query(`INSERT INTO demographic_daily
        (platform,account_id,campaign_id,day,age,gender,spend,impressions,clicks)
        SELECT 'google',$1,campaign_id,day,age,gender,SUM(spend),SUM(impressions),SUM(clicks)
        FROM jsonb_to_recordset($2) AS x(campaign_id text,day date,age text,gender text,spend numeric,impressions bigint,clicks bigint)
        GROUP BY campaign_id,day,age,gender`,[id,JSON.stringify(data)]);
      await client.query('COMMIT');
      console.log('Google Ads account '+id+' '+dimension+' updated ('+result.rowCount+' rows).');
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{});
      console.error('Google Ads account '+id+' '+dimension+' unavailable: '+(error.code || error.message.slice(0,330)));
    }
  }
}

async function sync(id) {
  const client = await db.connect();
  let locked = false;
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock(hashtextextended('google:' || $1,0)) AS locked", [id]);
    locked = lock.rows[0].locked;
    if (!locked) return;
    const [info] = await query(id, 'SELECT customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1');
    const account = info?.customer;
    if (!account?.currencyCode || !account?.timeZone) throw new Error('Google Ads did not return currency and time zone.');
    const name = account.descriptiveName || 'Google Ads ' + id;
    const w = range(account.timeZone);
    const between = `segments.date BETWEEN '${w.since}' AND '${w.until}'`;
    const campaignRows = await query(id, `SELECT campaign.id, campaign.name, campaign.advertising_channel_type, segments.date, ${metricCols}
      FROM campaign WHERE ${between}`);
    const adRows = await query(id, `SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.video_responsive_ad.videos, ad_group_ad.ad.video_responsive_ad.headlines, ad_group_ad.ad.video_ad.video.asset, campaign.id, segments.date, ${metricCols}
      FROM ad_group_ad WHERE ${between}`);
    // YouTube video assets give video ads a title and thumbnail. Optional: a failure here must not fail the sync.
    const videoIds = new Map();
    try {
      for (const r of await query(id, "SELECT asset.resource_name, asset.name, asset.youtube_video_asset.youtube_video_id FROM asset WHERE asset.type = 'YOUTUBE_VIDEO'"))
        videoIds.set(r.asset.resourceName, {youtube: r.asset.youtubeVideoAsset?.youtubeVideoId, name: r.asset.name});
    } catch (error) { console.error('Google Ads account ' + id + ': video assets unavailable (' + error.message.slice(0, 120) + ')'); }
    const networkRows = await query(id, `SELECT campaign.id, segments.date, segments.ad_network_type, metrics.cost_micros, metrics.impressions, metrics.clicks
      FROM campaign WHERE ${between}`);

    const campaigns = new Map();
    const daily = campaignRows.map(r => {
      campaigns.set(r.campaign.id, {id: r.campaign.id, name: r.campaign.name, objective: r.campaign.advertisingChannelType ?? null});
      return {campaign_id: r.campaign.id, day: r.segments.date, spend: micros(r.metrics.costMicros), impressions: int(r.metrics.impressions),
        clicks: int(r.metrics.clicks), conversions: int(r.metrics.conversions), revenue: String(r.metrics.conversionsValue ?? 0),
        views: int(r.metrics.videoTrueviewViews)};
    });
    const adMap = new Map();
    const adDaily = adRows.map(r => {
      const ad = r.adGroupAd.ad;
      const video = videoIds.get(ad.videoResponsiveAd?.videos?.[0]?.asset ?? ad.videoAd?.video?.asset);
      adMap.set(ad.id, {id: ad.id, campaign_id: r.campaign.id,
        name: ad.name || ad.videoResponsiveAd?.headlines?.[0]?.text || video?.name || 'Ad ' + ad.id, format: ad.type ?? null,
        thumb: video?.youtube ? 'https://img.youtube.com/vi/' + video.youtube + '/hqdefault.jpg' : null});
      return {ad_id: ad.id, campaign_id: r.campaign.id, day: r.segments.date, spend: micros(r.metrics.costMicros),
        impressions: int(r.metrics.impressions), clicks: int(r.metrics.clicks), conversions: int(r.metrics.conversions),
        revenue: String(r.metrics.conversionsValue ?? 0), views: int(r.metrics.videoTrueviewViews)};
    });
    const network = new Map();
    for (const r of networkRows) {
      const k = [r.campaign.id, r.segments.date, r.segments.adNetworkType].join('|');
      network.set(k, {campaign_id: r.campaign.id, day: r.segments.date, publisher: r.segments.adNetworkType,
        spend: micros(r.metrics.costMicros), impressions: int(r.metrics.impressions), clicks: int(r.metrics.clicks)});
    }
    // Ads can belong to campaigns with no campaign-level row only if the API disagrees with itself; guard FK anyway.
    for (const a of adMap.values()) if (!campaigns.has(a.campaign_id)) campaigns.set(a.campaign_id, {id: a.campaign_id, name: 'Campaign ' + a.campaign_id, objective: null});

    await client.query('BEGIN');
    await client.query(`INSERT INTO accounts (platform,id,name,currency,timezone) VALUES ('google',$1,$2,$3,$4)
      ON CONFLICT (platform,id) DO UPDATE SET name=excluded.name,currency=excluded.currency,timezone=excluded.timezone`,
      [id, name, account.currencyCode, account.timeZone]);
    await client.query(`INSERT INTO campaigns (platform,account_id,id,name,objective)
      SELECT 'google',$1,id,name,objective FROM jsonb_to_recordset($2) AS x(id text,name text,objective text)
      ON CONFLICT (platform,account_id,id) DO UPDATE SET name=excluded.name,objective=excluded.objective`,
      [id, JSON.stringify([...campaigns.values()])]);
    const clear = t => client.query(`DELETE FROM ${t} WHERE platform='google' AND account_id=$1 AND day BETWEEN $2 AND $3`, [id, w.since, w.until]);
    await clear('daily_performance');
    await client.query(`INSERT INTO daily_performance (platform,account_id,campaign_id,day,spend,impressions,clicks,conversions,revenue,views)
      SELECT 'google',$1,campaign_id,day,spend,impressions,clicks,conversions,revenue,views FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,spend numeric,impressions bigint,clicks bigint,conversions bigint,revenue numeric,views bigint)`,
      [id, JSON.stringify(daily)]);
    await client.query(`INSERT INTO ads (platform,account_id,id,campaign_id,name,format,thumbnail_url)
      SELECT 'google',$1,id,campaign_id,name,format,thumb FROM jsonb_to_recordset($2) AS x(id text,campaign_id text,name text,format text,thumb text)
      ON CONFLICT (platform,account_id,id) DO UPDATE SET campaign_id=excluded.campaign_id,name=excluded.name,format=excluded.format,thumbnail_url=excluded.thumbnail_url`,
      [id, JSON.stringify([...adMap.values()])]);
    await clear('ad_daily');
    await client.query(`INSERT INTO ad_daily (platform,account_id,ad_id,campaign_id,day,spend,impressions,clicks,conversions,revenue,views)
      SELECT 'google',$1,ad_id,campaign_id,day,spend,impressions,clicks,conversions,revenue,views FROM jsonb_to_recordset($2)
      AS x(ad_id text,campaign_id text,day date,spend numeric,impressions bigint,clicks bigint,conversions bigint,revenue numeric,views bigint)
      ON CONFLICT DO NOTHING`, [id, JSON.stringify(adDaily)]);
    await clear('platform_daily');
    await client.query(`INSERT INTO platform_daily (platform,account_id,campaign_id,day,publisher,spend,impressions,clicks)
      SELECT 'google',$1,campaign_id,day,publisher,spend,impressions,clicks FROM jsonb_to_recordset($2)
      AS x(campaign_id text,day date,publisher text,spend numeric,impressions bigint,clicks bigint)
      ON CONFLICT DO NOTHING`, [id, JSON.stringify([...network.values()])]);
    await client.query("UPDATE accounts SET last_success=now(),sync_status='Updated' WHERE platform='google' AND id=$1", [id]);
    await client.query('COMMIT');
    await syncDemographics(client,id,account.timeZone);
    console.log('Google Ads account ' + id + ' updated (' + daily.length + ' daily rows).');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    await client.query("UPDATE accounts SET sync_status='Sync failed' WHERE platform='google' AND id=$1", [id]).catch(() => {});
    throw error;
  } finally {
    try {
      if (locked) await client.query("SELECT pg_advisory_unlock(hashtextextended('google:' || $1,0))", [id]);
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
      console.error('Google Ads account ' + id + ': ' + (error.code ? 'database error ' + error.code : error.message));
      process.exitCode = 1;
    }
  }
} finally {
  await db.end();
}
