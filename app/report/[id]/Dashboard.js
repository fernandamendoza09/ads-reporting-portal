'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {METRICS, OBJECTIVES, sum, fmtInt, fmtPct, fmtMoney} from '../../../lib/metrics';

const COLORS = ['#5eead4', '#7cc4ff', '#ff9f7a', '#c59bff', '#ffd166'];
const STAGES = ['#7cc4ff', '#c59bff', '#ff7eb6', '#5eead4'];
const PUBLISHERS = {facebook: 'Facebook', instagram: 'Instagram', audience_network: 'Audience Network', messenger: 'Messenger',
  SEARCH: 'Google Search', SEARCH_PARTNERS: 'Search partners', CONTENT: 'Google Display', MIXED: 'Google (mixed)',
  YOUTUBE: 'YouTube', YOUTUBE_SEARCH: 'YouTube Search', YOUTUBE_WATCH: 'YouTube Videos', GOOGLE_TV: 'Google TV'};
const by = (rows, key) => Map.groupBy(rows, key);
const val = (key, t) => METRICS[key].get(t);
const show = (key, t, cur) => METRICS[key].fmt(val(key, t), cur);
const short = v => v == null ? '' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v * 100) / 100);

function Tip({tip}) {
  if (!tip) return null;
  return <div className="tip" style={{'--tip-x': tip.x + '%'}}><strong>{tip.title}</strong>
    {tip.lines.map(([label, value, color]) => <div key={label}><i style={{background: color}}/>{label}<b>{value}</b></div>)}</div>;
}

// One responsive SVG chart: optional bars (left axis) and lines (own scale). Hover shows a crosshair and tooltip.
function Chart({days, bars, lines}) {
  const [hover, setHover] = useState(null);
  const chart = useRef(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(220, Math.min(640, Math.round(entry.contentRect.width))));
    });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, []);
  const W = width, H = width < 400 ? 175 : 220, L = 46, R = 46, T = 12, B = 24;
  const n = days.length;
  const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
  const slot = (W - L - R) / Math.max(n, 1);
  const max = arr => Math.max(1e-9, ...arr.map(v => v ?? 0));
  const barMax = bars ? max(bars.values) : 0;
  const lineMax = lines.map(l => max(l.values));
  const yb = v => T + (H - T - B) * (1 - (v ?? 0) / barMax);
  const yl = (v, i) => T + (H - T - B) * (1 - (v ?? 0) / lineMax[i]);
  const first = bars || lines[0];
  const axisMax = bars ? barMax : lineMax[0];
  const fmtAxis = bars ? bars.axis : lines[0].axis;
  function move(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width * W;
    setHover(Math.min(n - 1, Math.max(0, Math.round((px - L) / ((W - L - R) / Math.max(n - 1, 1))))));
  }
  const tip = hover == null || hover >= n ? null : {x: x(hover) / W * 100, title: days[hover], lines: [
    ...(bars ? [[bars.name, bars.fmt(bars.values[hover]), bars.color]] : []),
    ...lines.map(l => [l.name, l.fmt(l.values[hover]), l.color])]};
  return <div className="chart-box" ref={chart}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={first.name + ' by day'} onPointerMove={e => e.pointerType === 'mouse' && move(e)} onClick={move} onPointerLeave={e => e.pointerType === 'mouse' && setHover(null)}>
      {[0, .5, 1].map(f => <g key={f}><line x1={L} x2={W - R} y1={T + (H - T - B) * f} y2={T + (H - T - B) * f} className="grid"/>
        <text x={L - 6} y={T + (H - T - B) * f + 4} textAnchor="end">{fmtAxis(axisMax * (1 - f))}</text></g>)}
      {bars && bars.values.map((v, i) => <rect key={i} x={x(i) - slot * .32} width={slot * .64} y={yb(v)} height={H - B - yb(v)}
        fill={bars.color} opacity={hover === i ? 1 : .55} rx="2"/>)}
      {lines.map((l, k) => <g key={l.name}>
        {lines.length + (bars ? 1 : 0) > 1 && k === 0 && bars && <text x={W - R + 6} y={T + 8}>{l.axis(lineMax[k])}</text>}
        <path d={l.values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + yl(v, k).toFixed(1)).join('')} fill="none" stroke={l.color} strokeWidth="2.5"/>
        {tip && <circle cx={x(hover)} cy={yl(l.values[hover], k)} r="4.5" fill={l.color}/>}</g>)}
      {tip && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="cross"/>}
      {days.map((d, i) => (i % Math.ceil(n / (W < 400 ? 4 : 7)) === 0) && <text key={d} x={x(i)} y={H - 6} textAnchor="middle">{d.slice(5)}</text>)}
    </svg><Tip tip={tip}/></div>;
}

function Funnel({total, video}) {
  const stages = [
    ['Impressions',total.impressions],
    ...(video ? [['YouTube public views',total.publicViews,'impressions',total.impressions]] : []),
    [video?'TrueView views':'Views',total.views,'impressions',total.impressions],
    ['Link clicks',total.clicks,video&&total.views?'TrueView views':total.views?'views':'impressions',total.views||total.impressions],
    ['Landing page views',total.lpv,'link clicks',total.clicks],
    ['Conversions',total.conversions,'landing page views',total.lpv],
  ].filter(([label,v])=>v>0 || (video && ['YouTube public views','TrueView views'].includes(label)));
  const top = Math.max(1,...stages.map(([,v])=>v??0));
  return <div className="funnel">{stages.map(([label,v,base,n],i)=><div key={label}>
    {v==null ? <div style={{display:'flex',justifyContent:'space-between',padding:'8px 12px',border:'1px dashed var(--muted)',borderRadius:6}}><span>{label}</span><b>—</b></div> :
      <div className="funnel-bar" style={{width:Math.max(4,v/top*100)+'%',background:STAGES[i%STAGES.length]}}><span>{label}</span><b>{fmtInt(v)}</b></div>}
    {v!=null && n>0 && <small>{fmtPct(v/n)} of {base}</small>}
  </div>)}</div>;
}

function GoogleBreakdown({rows,metric,currency,field}) {
  const totals = [...by(rows.filter(r=>r[field]),r=>r[field])].map(([label,list])=>[label,sum(list)[metric]])
    .sort(([a],[b])=>a.localeCompare(b));
  const total=totals.reduce((s,[,n])=>s+n,0);
  return <div style={{marginTop:14}}>
    <strong>{field==='age'?'Age':'Gender'}</strong>
    {!totals.length && <p>Unavailable for this selection.</p>}
    {totals.map(([key,value])=><div key={key} style={{marginTop:8}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:6,flexWrap:'wrap',fontSize:13}}>
        <span>{field==='gender'?GENDERS[key]?.[0]??key:key}</span>
        <span>{metric==='spend'?fmtMoney(value,currency):fmtInt(value)} · {fmtPct(total?value/total:null)}</span>
      </div>
      <div style={{background:'#ffffff16',height:5,borderRadius:4,marginTop:4}}>
        <div style={{height:'100%',borderRadius:4,background:field==='age'?COLORS[1]:COLORS[0],width:(total?100*value/total:0)+'%'}}/>
      </div>
    </div>)}
  </div>;
}

function Audience({rows,metric,currency}) {
  const google=rows.filter(r=>r.age===''||r.gender==='');
  const joint=rows.filter(r=>r.age!==''&&r.gender!=='');
  if(!google.length)return <Demographics rows={joint} metric={metric} currency={currency}/>;
  return <>
    {!!joint.length && <><h3>Meta Ads</h3><Demographics rows={joint} metric={metric} currency={currency}/><h3>Google Ads</h3></>}
    <small>Percentages use the reported total for each breakdown. Coverage may vary by day.</small>
    <GoogleBreakdown rows={google} metric={metric} currency={currency} field="age"/>
    <GoogleBreakdown rows={google} metric={metric} currency={currency} field="gender"/>
  </>;
}

const GENDERS = {female: ['Female', '#ff7eb6'], male: ['Male', '#7cc4ff'], unknown: ['Unknown', '#c59bff']};
function Demographics({rows, metric, currency}) {
  const [hover, setHover] = useState(null);
  const ages = [...new Set(rows.map(r => r.age))].sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
  if (!ages.length) return <p>No demographic data synced for this selection yet.</p>;
  const cell = (age, g) => rows.filter(r => r.age === age && r.gender === g).reduce((s, r) => s + (+r[metric] || 0), 0);
  const genders = Object.keys(GENDERS).filter(g => rows.some(r => r.gender === g));
  const data = ages.map(age => ({age, vals: genders.map(g => cell(age, g))}));
  const total = data.reduce((s, d) => s + d.vals.reduce((a, b) => a + b, 0), 0) || 1;
  const max = Math.max(1e-9, ...data.flatMap(d => d.vals));
  const f = v => metric === 'spend' ? fmtMoney(v, currency) : fmtInt(v);
  return <div><div className="demo-legend">{genders.map(g => <span key={g}><i style={{background: GENDERS[g][1]}}/>{GENDERS[g][0]}</span>)}</div>
    <div className="demo-chart">{data.map(d => <div className="demo-col" key={d.age} onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)}>
      <div className="demo-bars">{d.vals.map((v, i) => <div key={i} className="demo-bar" style={{height: v / max * 100 + '%', background: GENDERS[genders[i]][1]}}/>)}</div>
      <small>{d.age}</small></div>)}</div>
    <p className="heat-read">{hover ? hover.age + ' · ' + hover.vals.map((v, i) => GENDERS[genders[i]][0] + ' ' + f(v)).join(' · ') + ' · ' + fmtPct(hover.vals.reduce((a, b) => a + b, 0) / total) + ' of total'
      : 'Hover an age group for details'}</p></div>;
}

function Heatmap({rows, metric, currency}) {
  const [hover, setHover] = useState(null);
  const daily = [...by(rows, r => r.day)].map(([day, items]) => [day, val(metric, sum(items))]).sort(([a], [b]) => a.localeCompare(b));
  if (!daily.length) return null;
  const max = Math.max(1e-9, ...daily.map(([, v]) => v ?? 0));
  const dow = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const cells = Array(dow(daily[0][0])).fill(null).concat(daily);
  while (cells.length % 7) cells.push(null);
  return <div><div className="heat">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <small key={i}>{d}</small>)}
    {cells.map((c, i) => c ? <button type="button" key={i} className="cell" onMouseEnter={() => setHover(c)} onClick={() => setHover(c)} onFocus={() => setHover(c)}
      style={{background: `color-mix(in srgb, #c59bff ${Math.round(8 + (c[1] ?? 0) / max * 92)}%, var(--bg))`}}
      aria-label={c[0] + ' ' + METRICS[metric].fmt(c[1], currency)}/> : <span key={i}/>)}</div>
    <p className="heat-read">{hover ? hover[0] + ' · ' + METRICS[metric].label + ' ' + METRICS[metric].fmt(hover[1], currency) : 'Select a day to see ' + METRICS[metric].label.toLowerCase()}</p></div>;
}

export default function Dashboard({rows, platformRows, creativeRows, demographicRows = [], admin = false}) {
  const currencies = [...by(rows, r => r.currency)].sort((a, b) => b[1].length - a[1].length).map(([c]) => c);
  const allDays = [...new Set(rows.map(r => r.day))].sort();
  const [currency, setCurrency] = useState(currencies[0]);
  const [selectedObjective, setObjective] = useState('all');
  const [account, setAccount] = useState('');
  const [campaign, setCampaign] = useState('');
  const [range, setRange] = useState('all');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [sort, setSort] = useState({key: 'spend', dir: -1});
  const [creativeSort, setCreativeSort] = useState('');
  const [heatMetric, setHeatMetric] = useState('');
  const [demoMetric, setDemoMetric] = useState('impressions');

  const last = allDays[allDays.length - 1];
  const bounds = useMemo(() => {
    if (range === 'custom') return [start, end];
    if (range === 'all' || !last) return ['', ''];
    const d = new Date(last + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (+range - 1));
    return [d.toISOString().slice(0, 10), ''];
  }, [range, start, end, last]);
  const inRange = r => (!bounds[0] || r.day >= bounds[0]) && (!bounds[1] || r.day <= bounds[1]);

  const inCurrency = rows.filter(r => r.currency === currency);
  const present = new Set(inCurrency.map(r => r.objective));
  const videoOnly = present.size === 1 && present.has('video');
  const objective = videoOnly ? 'video' : present.has(selectedObjective) ? selectedObjective : 'all';
  const objectives = videoOnly ? ['video'] : ['all', ...Object.keys(OBJECTIVES).filter(k => k !== 'all' && present.has(k))];
  const cfg = OBJECTIVES[objective] ?? OBJECTIVES.all;
  const scoped = inCurrency.filter(r => (objective === 'all' || r.objective === objective) && (!admin || !account || r.account_id === account));
  const campaigns = [...by(scoped, r => r.ck)];
  const activeCampaign = campaigns.some(([k]) => k === campaign) ? campaign : '';
  const filtered = scoped.filter(r => inRange(r) && (!activeCampaign || r.ck === activeCampaign));
  const total = sum(filtered);
  const days = [...new Set(filtered.map(r => r.day))].sort();
  const perDay = days.map(d => sum(filtered.filter(r => r.day === d)));
  const dayRows = by(filtered, r => r.day);
  const series = key => days.map(d => val(key, sum(dayRows.get(d))));
  const resultKey = cfg.result;

  const keys = new Set(filtered.map(r => r.ck));
  const creatives = [...by(creativeRows.filter(r => r.currency === currency && keys.has(r.ck) && inRange(r)), r => r.ad_id)]
    .map(([id, items]) => ({id, t: sum(items), ...items[0]}));
  const traffic = objective === 'traffic', video = objective === 'video';
  const cardKeys = video ? ['spend', 'views', 'cpv', 'viewRate'] : traffic ? ['spend', 'clicks', 'ctr', 'cpc'] : [...new Set([...cfg.creative, 'ctr', 'conversions'])];
  const rankKeys = video ? ['views', 'cpv', 'viewRate', 'spend'] : traffic ? ['clicks', 'ctr', 'cpc', 'spend'] : [...new Set([...cfg.creative, 'ctr', 'conversions', 'spend'])];
  const cSortKey = rankKeys.includes(creativeSort) ? creativeSort : video ? 'views' : traffic ? 'clicks' : cfg.creative[cfg.creative.length - 1];
  const ranked = creatives.sort((a, b) => (val(cSortKey, b.t) ?? -1) - (val(cSortKey, a.t) ?? -1));
  const demographics = demographicRows.filter(r => r.currency === currency && keys.has(r.ck) && inRange(r));
  const platforms = [...by(platformRows.filter(r => r.currency === currency && keys.has(r.ck) && inRange(r)), r => r.publisher)]
    .map(([name, items]) => ({name, t: sum(items)})).sort((a, b) => b.t.spend - a.t.spend);
  const platformSpend = platforms.reduce((s, p) => s + p.t.spend, 0) || 1;

  const table = [...by(filtered, r => r.ck)].map(([key, items]) => ({key, t: sum(items), item: items[0]}));
  const sortVal = row => sort.key === 'campaign' ? row.item.campaign : sort.key === 'account' ? row.item.account : val(sort.key, row.t);
  table.sort((a, b) => {
    const x = sortVal(a), y = sortVal(b);
    return (typeof x === 'string' ? x.localeCompare(y) : (x ?? -Infinity) - (y ?? -Infinity)) * sort.dir;
  });
  const th = (key, label) => <th key={key} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
    <button type="button" className="sort" onClick={() => setSort(s => ({key, dir: s.key === key ? -s.dir : key === 'campaign' || key === 'account' ? 1 : -1}))}>
      {label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>;
  const pick = ck => {
    const row = rows.find(r => r.ck === ck);
    setCampaign(ck);
    if (row && objective !== 'all') setObjective(row.objective);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };
  const detail = activeCampaign && filtered[0];
  const heatKey = cfg.kpis.includes(heatMetric) ? heatMetric : resultKey;

  return <div className="report-dashboard">
    <div className="panel filters">
      <label>Date range<select value={range} onChange={e => setRange(e.target.value)}>
        <option value="all">All dates</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="custom">Custom…</option></select></label>
      {range === 'custom' && <><label>Start<input type="date" value={start} onChange={e => setStart(e.target.value)}/></label>
        <label>End<input type="date" value={end} onChange={e => setEnd(e.target.value)}/></label></>}
      {admin && <label>Account<select value={account} onChange={e => setAccount(e.target.value)}><option value="">All accounts</option>
        {[...by(inCurrency, r => r.account_id)].map(([k, [r]]) => <option key={k} value={k}>{r.account}</option>)}</select></label>}
      <label>Campaign<select value={activeCampaign} onChange={e => setCampaign(e.target.value)}><option value="">All campaigns</option>
        {campaigns.map(([k, [r]]) => <option key={k} value={k}>{r.campaign}</option>)}</select></label>
      {currencies.length > 1 && <label>Currency<select value={currency} onChange={e => {setCurrency(e.target.value); setAccount(''); setCampaign('');}}>
        {currencies.map(c => <option key={c}>{c}</option>)}</select></label>}
    </div>
    <div className="seg" role="tablist" aria-label="Campaign objective">
      {objectives.map(k => <button type="button" role="tab" aria-selected={objective === k} key={k}
        className={objective === k ? 'on' : ''} onClick={() => setObjective(k)}>{OBJECTIVES[k].label}</button>)}</div>

    {detail && <div className="panel detail"><div><span className="eyebrow">Campaign detail · {OBJECTIVES[detail.objective]?.label ?? 'Other'}</span>
      <h2>{detail.campaign}</h2></div><button type="button" className="secondary" onClick={() => setCampaign('')}>← All campaigns</button></div>}

    {!filtered.length ? <section className="panel"><h2>No results for this selection</h2><p>Try a different date range, objective, or campaign.</p></section> : <>
    <section className="metrics" aria-label={currency + ' totals'}>
      {cfg.kpis.map(k => <div className="panel metric" key={k}><span>{METRICS[k].label}{METRICS[k].money && <small>{currency}</small>}</span>
        <strong>{show(k, total, currency)}</strong>
        {k==='publicViews' && total.publicViews == null && <small>Incomplete data for this selection</small>}</div>)}</section>

    <div className="grid2">
      <section className="panel"><h2>{METRICS[cfg.trend].label} over time</h2>
        <Chart days={days} lines={[{name: METRICS[cfg.trend].label, color: COLORS[0], values: series(cfg.trend),
          fmt: v => METRICS[cfg.trend].fmt(v, currency), axis: short}]}/></section>
      <section className="panel"><h2>Spend vs {METRICS[resultKey].label.toLowerCase()}</h2>
        <Chart days={days} bars={{name: 'Spend', color: '#ffd166', values: series('spend'), fmt: v => fmtMoney(v, currency), axis: short}}
          lines={[{name: METRICS[resultKey].label, color: COLORS[0], values: series(resultKey), fmt: v => METRICS[resultKey].fmt(v, currency), axis: short}]}/></section>
    </div>
    <div className="grid2">
      <section className="panel"><h2>Funnel</h2><Funnel video={video} total={total} currency={currency}/></section>
      <section className="panel"><h2>Platform breakdown</h2>
        {platforms.length ? platforms.map((p, i) => <div className="plat" key={p.name} title={fmtInt(p.t.impressions) + ' impressions'}>
          <div className="plat-head"><span>{PUBLISHERS[p.name] ?? p.name}</span><span>{fmtMoney(p.t.spend, currency)} · {fmtPct(p.t.spend / platformSpend)} · CTR {fmtPct(p.t.clicks / p.t.impressions)}</span></div>
          <div className="plat-track"><div style={{width: p.t.spend / platformSpend * 100 + '%', background: COLORS[i % 5]}}/></div></div>)
          : <p>No platform breakdown synced yet.</p>}</section>
    </div>
    <div className="grid2">
      <section className="panel"><div className="head-row"><h2>Daily heatmap</h2>
      <select aria-label="Heatmap metric" value={heatKey} onChange={e => setHeatMetric(e.target.value)}>
        {cfg.kpis.map(k => <option key={k} value={k}>{METRICS[k].label}</option>)}</select></div>
      <Heatmap key={heatKey} rows={filtered} metric={heatKey} currency={currency}/></section>
    <section className="panel"><div className="head-row"><h2>Demographics</h2>
      <select aria-label="Demographic metric" value={demoMetric} onChange={e => setDemoMetric(e.target.value)}>
        <option value="impressions">Impressions</option><option value="clicks">Link clicks</option><option value="spend">Spend</option></select></div>
      <Audience rows={demographics} metric={demoMetric} currency={currency}/></section></div>

    {!activeCampaign && table.length > 2 && <section className="panel table-panel"><h2>Campaign breakdown <small>· select a row for details</small></h2>
      <p className="report-scroll-hint">Swipe the table to see more metrics.</p>
      <div className="scroller" tabIndex={0} role="region" aria-label="Campaign breakdown metrics"><table><thead><tr>{th('campaign', 'Campaign')}{admin && th('account', 'Account')}
        {cfg.columns.map(k => th(k, METRICS[k].label))}</tr></thead><tbody>
        {table.map(({key, t, item}) => <tr key={key} className="click" tabIndex={0} onClick={() => pick(key)}
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(key))}>
          <th scope="row">{item.campaign}<br/><small>{OBJECTIVES[item.objective]?.label ?? 'Other'}</small></th>{admin && <td>{item.account}</td>}
          {cfg.columns.map(k => <td key={k}>{show(k, t, currency)}</td>)}</tr>)}</tbody></table></div></section>}

    <section className="panel"><div className="head-row"><h2>Creatives</h2>
      <label className="inline">Rank by<select value={cSortKey} onChange={e => setCreativeSort(e.target.value)}>
        {rankKeys.map(k => <option key={k} value={k}>{METRICS[k].label}</option>)}</select></label></div>
      {ranked.length ? <div className="gallery">{ranked.map((c, i) => <article className="creative" key={c.id}>
        <div className="thumb">{c.thumb ? <img src={c.thumb} alt={c.ad} loading="lazy" referrerPolicy="no-referrer"/> : <span>No preview</span>}
          <b className="rank">#{i + 1}</b>{c.format && <em>{c.format}</em>}</div>
        <div className="creative-body"><strong>{c.ad}</strong><small>{rows.find(r => r.ck === c.ck)?.campaign}</small>
          <dl>{cardKeys.slice(0, 4).map(k => <div key={k}><dt>{METRICS[k].label}</dt><dd>{show(k, c.t, currency)}</dd></div>)}</dl></div>
      </article>)}</div> : <p>No creative data synced for this selection yet.</p>}</section>
    </>}
  </div>;
}
