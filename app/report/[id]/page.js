import {notFound, redirect} from 'next/navigation';
import db from '../../../lib/db.mjs';
import {identity} from '../../../lib/auth';
import {demoRows, demoPlatformRows, demoCreativeRows, demoDemographicRows, release as demoRelease} from '../../../lib/demo';
import {campaignKey, objectiveOf} from '../../../lib/metrics';
import PublicViews from './PublicViews';
import Share from './Share';
export const dynamic = 'force-dynamic';
export const metadata = {robots:{index:false,follow:false},referrer:'no-referrer'};
import Dashboard from './Dashboard';


const NUM = ['spend','impressions','reach','clicks','lpv','conversions','revenue','views'];
const num = row => { for (const k of NUM) if (row[k] != null) row[k] = Number(row[k]); return row; };

export default async function Report({params}) {
  const {id} = await params;
  const shared = /^s-[0-9a-f]{48}$/.test(id);
  const token = shared ? id.slice(2) : null;
  let link = null;
  const demo = id === 'demo';
  let release = demoRelease;
  let rows = demoRows;
  let platformRows = demoPlatformRows;
  let creativeRows = demoCreativeRows;
  let demographicRows = demoDemographicRows;
  let admin = false;
  let accounts = [{name: 'United States', sync_status: 'Demo data'}, {name: 'Mexico', sync_status: 'Demo data'}];
  if (demo) {
    if (!(await identity())?.admin) notFound();
  } else {
    if (!shared && !/^\d{1,18}$/.test(id)) notFound();
    const user = shared ? {admin:false} : await identity();
    if (!user) redirect('/');
    admin = user.admin;
    if (!process.env.DATABASE_URL) notFound();
    const result = shared
      ? await db.query('SELECT r.id,r.artist,r.title FROM releases r JOIN report_links l ON l.release_id=r.id WHERE l.token=$1',[token])
      : await db.query(`SELECT artist,title FROM releases r WHERE id=$1
      AND ($2::boolean OR EXISTS(SELECT 1 FROM release_access WHERE email=$3 AND release_id=r.id))`, [id,user.admin,user.email]);
    release = result.rows[0];
    if (!release) notFound();
    if (admin) link = (await db.query('SELECT token FROM report_links WHERE release_id=$1',[id])).rows[0]?.token ?? null;
    const access = shared
      ? 'c.release_id=$1 AND EXISTS(SELECT 1 FROM report_links WHERE release_id=c.release_id AND token=$2)'
      : `c.release_id=$1 AND ($2::boolean OR EXISTS(
      SELECT 1 FROM release_access WHERE email=$3 AND release_id=c.release_id))`;
    const args = shared ? [release.id,token] : [id,user.admin,user.email];
    const [metrics, status, platforms, creatives, demographics] = await Promise.all([
      db.query(`SELECT d.*,y.public_views,d.day::text AS day,c.name AS campaign,c.objective,a.name AS account,a.currency
        FROM daily_performance d JOIN campaigns c ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
        JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id)
        LEFT JOIN youtube_public_daily y ON (y.platform,y.account_id,y.campaign_id,y.day)=(d.platform,d.account_id,d.campaign_id,d.day)
        WHERE ${access} ORDER BY d.day,c.name`, args),
      db.query(`SELECT DISTINCT a.name,a.id,a.platform,a.last_success,a.sync_status FROM accounts a
        JOIN campaigns c ON (a.platform,a.id)=(c.platform,c.account_id) WHERE ${access} ORDER BY a.name`, args),
      db.query(`SELECT p.platform,p.account_id,p.campaign_id,p.day::text AS day,p.publisher,p.spend,p.impressions,p.clicks,a.currency
        FROM platform_daily p JOIN campaigns c ON (p.platform,p.account_id,p.campaign_id)=(c.platform,c.account_id,c.id)
        JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id) WHERE ${access}`, args),
      db.query(`SELECT d.platform,d.account_id,d.campaign_id,d.ad_id,d.day::text AS day,d.spend,d.impressions,d.clicks,d.lpv,d.conversions,d.revenue,d.views,
          x.name AS ad,x.thumbnail_url AS thumb,x.format,a.currency
        FROM ad_daily d JOIN ads x ON (d.platform,d.account_id,d.ad_id)=(x.platform,x.account_id,x.id)
        JOIN campaigns c ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
        JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id) WHERE ${access}`, args),
      db.query(`SELECT p.platform,p.account_id,p.campaign_id,p.day::text AS day,p.age,p.gender,p.spend,p.impressions,p.clicks,a.currency
        FROM demographic_daily p JOIN campaigns c ON (p.platform,p.account_id,p.campaign_id)=(c.platform,c.account_id,c.id)
        JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id) WHERE ${access}`, args),
    ]);
    rows = metrics.rows.map(num);
    platformRows = platforms.rows.map(r => num({...r, ck: campaignKey(r)}));
    creativeRows = creatives.rows.map(r => num({...r, ck: campaignKey(r)}));
    demographicRows = demographics.rows.map(r => num({...r, ck: campaignKey(r)}));
    accounts = status.rows;
  }
  const inputs = admin ? rows.filter(r=>r.platform==='google' && objectiveOf(r.objective)==='video')
    .map(r=>({ck:campaignKey(r),campaign:r.campaign,account:r.account,campaign_id:r.campaign_id,account_id:r.account_id,day:r.day,public_views:r.public_views ?? null})) : [];
  rows = rows.map(r => ({publicViews:r.public_views == null ? null : Number(r.public_views), account_id: r.account_id, account: r.account, currency: r.currency, ck: campaignKey(r),
    campaign: r.campaign, objective: objectiveOf(r.objective), day: r.day, spend: r.spend, impressions: r.impressions,
    reach: r.reach ?? null, clicks: r.clicks, lpv: r.lpv ?? null, conversions: r.conversions ?? null, revenue: r.revenue ?? null, views: r.views ?? null}));
  demographicRows = demographicRows.map(r => ({ck: r.ck, currency: r.currency, day: r.day, age: r.age, gender: r.gender,
    spend: r.spend, impressions: r.impressions, clicks: r.clicks}));
  const objectiveByCampaign = new Map(rows.map(r => [r.ck, r.objective]));
  creativeRows = creativeRows.map(r => ({ck: r.ck, currency: r.currency, day: r.day, ad_id: r.ad_id, ad: r.ad, format: r.format,
    thumb: r.thumb, spend: r.spend, impressions: r.impressions, clicks: r.clicks, lpv: r.lpv ?? null,
    conversions: r.conversions ?? null, revenue: r.revenue ?? null, views: r.views ?? null, objective: objectiveByCampaign.get(r.ck) || 'unknown'}));
  if (shared) {
    const keys = new Map();
    const alias = value => {
      if (!keys.has(value)) keys.set(value, String(keys.size+1));
      return keys.get(value);
    };
    for (const group of [rows, platformRows, demographicRows, creativeRows]) {
      for (const r of group) {
        if (r.ad_id != null) r.ad_id = alias('ad/'+r.ck+'/'+r.ad_id);
        r.ck = alias('campaign/'+r.ck);
        delete r.account_id;
        delete r.account;
        delete r.campaign_id;
      }
    }
  }
  const fresh = accounts.map(a => ({key: String(a.id ?? a.name), name: a.name, status: a.sync_status,
    at: a.last_success ? new Date(a.last_success).toISOString().slice(0,16).replace('T',' ') + ' UTC' : null}));
  return <>
    <div className="intro report-intro">{!shared && <a href="/">← All reports</a>}<div className="eyebrow">{release.artist}{demo && ' · Fictional demo'}</div><h1>{release.title}</h1><p>{[...new Set(accounts.map(a => a.platform === 'google' ? 'Google Ads & YouTube' : 'Meta Ads'))].join(' + ') || 'Meta Ads'} performance</p></div>
    {admin && <Share id={id} token={link}/>}
    {admin && <PublicViews release={id} rows={inputs}/>}
    <Dashboard rows={rows} platformRows={platformRows} creativeRows={creativeRows} demographicRows={demographicRows} admin={!!admin}/>
    {admin && <section className="panel"><h2>Data freshness</h2>{fresh.map(a =>
      <div className="access-row" key={a.key}><strong>{a.name}</strong><span>{a.status} · {a.at ?? 'No live sync yet'}</span></div>
    )}</section>}
  </>;
}
