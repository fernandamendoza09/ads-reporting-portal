import {notFound, redirect} from 'next/navigation';
import db from '../../../lib/db.mjs';
import {identity} from '../../../lib/auth';
import {demoRows, release as demoRelease} from '../../../lib/demo';

const number = new Intl.NumberFormat('en-US');
const money = (value, currency) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency, currencyDisplay: 'code',
}).format(value);

function summarize(rows) {
  return rows.reduce((total, row) => ({
    spend: total.spend + Number(row.spend),
    impressions: total.impressions + Number(row.impressions),
    clicks: total.clicks + Number(row.clicks),
    lpv: total.lpv === null || row.lpv === null ? null : total.lpv + Number(row.lpv),
  }), {spend: 0, impressions: 0, clicks: 0, lpv: 0});
}
function group(rows, key) {
  return Map.groupBy(rows, key);
}
const campaignKey = r => [r.platform || 'meta', r.account_id, r.campaign_id].join(':');
const dateFilter = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';

export default async function Report({params, searchParams}) {
  const {id} = await params;
  const filter = await searchParams;
  const demo = id === 'demo';
  let release = demoRelease;
  let rows = demoRows;
  let accounts = [{name: 'United States', sync_status: 'Demo data'}, {name: 'Mexico', sync_status: 'Demo data'}];
  if (!demo) {
    if (!/^\d{1,18}$/.test(id)) notFound();
    const user = await identity();
    if (!user) redirect('/');
    if (!process.env.DATABASE_URL) notFound();
    const result = await db.query(`SELECT artist,title FROM releases r WHERE id=$1
      AND ($2::boolean OR EXISTS(SELECT 1 FROM release_access WHERE email=$3 AND release_id=r.id))`, [id,user.admin,user.email]);
    release = result.rows[0];
    if (!release) notFound();
    const access = `c.release_id=$1 AND ($2::boolean OR EXISTS(
      SELECT 1 FROM release_access WHERE email=$3 AND release_id=c.release_id))`;
    const [metrics, status] = await Promise.all([
      db.query(`SELECT d.*,d.day::text AS day,c.name AS campaign,a.name AS account,a.currency
        FROM daily_performance d JOIN campaigns c ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
        JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id)
        WHERE ${access} ORDER BY d.day,c.name`, [id,user.admin,user.email]),
      db.query(`SELECT DISTINCT a.name,a.id,a.platform,a.last_success,a.sync_status FROM accounts a
        JOIN campaigns c ON (a.platform,a.id)=(c.platform,c.account_id) WHERE ${access} ORDER BY a.name`, [id,user.admin,user.email]),
    ]);
    rows = metrics.rows;
    accounts = status.rows;
  }
  const accountOptions = group(rows, r => r.account_id);
  const campaignOptions = group(rows, campaignKey);
  const start = dateFilter(filter.start);
  const end = dateFilter(filter.end);
  const account = accountOptions.has(filter.account) ? filter.account : '';
  const campaign = campaignOptions.has(filter.campaign) ? filter.campaign : '';
  const filtered = rows.filter(r => (!start || r.day >= start) && (!end || r.day <= end)
    && (!account || r.account_id === account) && (!campaign || campaignKey(r) === campaign));
  const currencies = group(filtered, r => r.currency);
  const orderedDays = [...group(filtered, r => r.day)].sort(([a], [b]) => a.localeCompare(b));
  const chart = orderedDays.map(([day, daily]) => ({day, ...summarize(daily)}));
  const max = Math.max(1, ...chart.map(d => d.clicks));
  return <>
    <div className="intro report-intro"><a href="/">← All reports</a><div className="eyebrow">{release.artist}{demo && ' · Fictional demo'}</div><h1>{release.title}</h1><p>Meta Ads performance</p></div>
    <form className="panel filters">
      <label>Start date<input type="date" name="start" defaultValue={start}/></label>
      <label>End date<input type="date" name="end" defaultValue={end}/></label>
      <label>Account<select name="account" defaultValue={account}><option value="">All accounts</option>
        {[...accountOptions].map(([key, [row]]) => <option key={key} value={key}>{row.account}</option>)}
      </select></label>
      <label>Campaign<select name="campaign" defaultValue={campaign}><option value="">All campaigns</option>
        {[...campaignOptions].map(([key, [row]]) => <option key={key} value={key}>{row.campaign}</option>)}
      </select></label><button>Apply filters</button>
    </form>
    {!filtered.length && <section className="panel"><h2>No results for this selection</h2><p>Try a different date range or campaign.</p></section>}
    {[...currencies].map(([currency, items]) => {
      const t = summarize(items);
      return <section className="metrics" key={currency} aria-label={currency + ' totals'}>
        {[['Spend',money(t.spend,currency)],['Impressions',number.format(t.impressions)],['Link clicks',number.format(t.clicks)],
          ['Landing page views',t.lpv === null ? '—' : number.format(t.lpv)],['Cost per LPV',t.lpv ? money(t.spend/t.lpv,currency) : '—']]
          .map(([label,value]) => <div className="panel metric" key={label}><span>{label} <small>{currency}</small></span><strong>{value}</strong></div>)}
      </section>;
    })}
    {!!chart.length && <section className="panel"><h2>Daily link clicks</h2><div className="chart">
      {chart.map(d => <div key={d.day} className="bar-wrap" title={d.day + ' · ' + number.format(d.clicks) + ' clicks'}>
        <div className="bar-space"><div className="bar" style={{height: (d.clicks/max*100) + '%'}}/></div><span>{d.day.slice(5)}</span>
      </div>)}</div>
      <details><summary>Daily values</summary><table><thead><tr><th>Date</th><th>Link clicks</th></tr></thead><tbody>
        {chart.map(d => <tr key={d.day}><td>{d.day}</td><td>{number.format(d.clicks)}</td></tr>)}
      </tbody></table></details>
    </section>}
    {!!filtered.length && <section className="panel table-panel"><h2>Campaign breakdown</h2>
      <div className="scroller"><table><thead><tr>{['Campaign','Account','Spend','Impressions','Link clicks','LPVs','Cost per LPV'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {[...group(filtered,campaignKey)].map(([key,items]) => {
          const t = summarize(items);
          const item = items[0];
          return <tr key={key}><th scope="row">{item.campaign}</th><td>{item.account}</td><td>{money(t.spend,item.currency)}</td>
            <td>{number.format(t.impressions)}</td><td>{number.format(t.clicks)}</td><td>{t.lpv === null ? '—' : number.format(t.lpv)}</td>
            <td>{t.lpv ? money(t.spend/t.lpv,item.currency) : '—'}</td></tr>;
        })}
      </tbody></table></div>
    </section>}
    <section className="panel"><h2>Data freshness</h2>{accounts.map(a =>
      <div className="access-row" key={a.id ?? a.name}><strong>{a.name}</strong><span>{a.sync_status} · {a.last_success ? new Date(a.last_success).toISOString().slice(0,16).replace('T',' ') + ' UTC' : 'No live sync yet'}</span></div>
    )}</section>
  </>;
}
