// Pure helpers shared by the server page and the client dashboard.
export const campaignKey = r => [r.platform || 'meta', r.account_id, r.campaign_id].join(':');

const OBJECTIVE_MAP = {
  awareness: ['OUTCOME_AWARENESS', 'REACH', 'BRAND_AWARENESS', 'VIDEO_VIEWS'],
  traffic: ['OUTCOME_TRAFFIC', 'LINK_CLICKS', 'TRAFFIC'],
  conversions: ['OUTCOME_LEADS', 'OUTCOME_ENGAGEMENT', 'OUTCOME_APP_PROMOTION', 'CONVERSIONS', 'LEAD_GENERATION', 'POST_ENGAGEMENT'],
  video: ['VIDEO', 'DEMAND_GEN'],
  sales: ['OUTCOME_SALES', 'PRODUCT_CATALOG_SALES'],
};
export function objectiveOf(raw) {
  if (raw in OBJECTIVE_MAP) return raw;
  if (typeof raw === 'string' && Object.hasOwn(OBJECTIVE_MAP, raw)) return raw;
  const value = String(raw || '').toUpperCase();
  return Object.keys(OBJECTIVE_MAP).find(key => OBJECTIVE_MAP[key].includes(value)) || 'unknown';
}

const int = new Intl.NumberFormat('en-US');
const dec = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2, minimumFractionDigits: 2});
export const fmtInt = v => v == null ? '—' : int.format(Math.round(v));
export const fmtPct = v => v == null ? '—' : (v * 100).toFixed(2) + '%';
export const fmtX = v => v == null ? '—' : v.toFixed(2) + '×';
export const fmtDec = v => v == null ? '—' : dec.format(v);
export const fmtMoney = (v, currency) => v == null ? '—' : new Intl.NumberFormat('en-US', {
  style: 'currency', currency, currencyDisplay: 'code',
}).format(v);

export function sum(rows) {
  const t = {spend: 0, impressions: 0, reach: 0, clicks: 0, lpv: 0, conversions: 0, revenue: 0, publicViews: rows.length ? 0 : null, views: 0};
  for (const r of rows) {
    t.spend += +r.spend; t.impressions += +r.impressions; t.reach += +(r.reach || 0);
    t.clicks += +r.clicks; t.conversions += +(r.conversions || 0); t.revenue += +(r.revenue || 0); t.views += +(r.views || 0);
    t.publicViews = t.publicViews == null || r.publicViews == null ? null : t.publicViews + Number(r.publicViews);
    t.lpv = t.lpv === null || r.lpv == null ? null : t.lpv + +r.lpv;
  }
  return t;
}
const div = (a, b) => b ? a / b : null;

// Every metric: how to read it from a summed total and how to print it.
export const METRICS = {
  spend: {label: 'Spend', get: t => t.spend, fmt: (v, c) => fmtMoney(v, c), money: true},
  impressions: {label: 'Impressions', get: t => t.impressions, fmt: fmtInt},
  reach: {label: 'Reach', get: t => t.reach || null, fmt: fmtInt},
  frequency: {label: 'Frequency', get: t => div(t.impressions, t.reach), fmt: fmtDec},
  cpm: {label: 'CPM', get: t => div(t.spend * 1000, t.impressions), fmt: (v, c) => fmtMoney(v, c), money: true},
  publicViews: {label: 'YouTube public views', get: t => t.publicViews, fmt: fmtInt},
  views: {label: 'TrueView views', get: t => t.views, fmt: fmtInt},
  cpv: {label: 'TrueView CPV', get: t => div(t.spend, t.views), fmt: (v, c) => fmtMoney(v, c), money: true},
  viewRate: {label: 'TrueView view rate', get: t => div(t.views, t.impressions), fmt: fmtPct},
  clicks: {label: 'Link clicks', get: t => t.clicks, fmt: fmtInt},
  ctr: {label: 'CTR', get: t => div(t.clicks, t.impressions), fmt: fmtPct},
  cpc: {label: 'CPC', get: t => div(t.spend, t.clicks), fmt: (v, c) => fmtMoney(v, c), money: true},
  lpv: {label: 'Landing page views', get: t => t.lpv, fmt: fmtInt},
  costLpv: {label: 'Cost per LPV', get: t => t.lpv ? t.spend / t.lpv : null, fmt: (v, c) => fmtMoney(v, c), money: true},
  conversions: {label: 'Conversions', get: t => t.conversions || null, fmt: fmtInt},
  cpa: {label: 'CPA', get: t => div(t.spend, t.conversions), fmt: (v, c) => fmtMoney(v, c), money: true},
  convRate: {label: 'Conversion rate', get: t => div(t.conversions, t.clicks), fmt: fmtPct},
  revenue: {label: 'Revenue', get: t => t.revenue || null, fmt: (v, c) => fmtMoney(v, c), money: true},
  roas: {label: 'ROAS', get: t => div(t.revenue, t.spend), fmt: fmtX},
  aov: {label: 'Avg. order value', get: t => div(t.revenue, t.conversions), fmt: (v, c) => fmtMoney(v, c), money: true},
};

export const OBJECTIVES = {
  all: {label: 'All objectives', kpis: ['spend', 'impressions', 'clicks', 'ctr', 'lpv', 'costLpv'],
    result: 'clicks', trend: 'clicks', columns: ['spend', 'impressions', 'clicks', 'lpv', 'costLpv'], creative: ['spend', 'ctr', 'conversions']},
  awareness: {label: 'Awareness', kpis: ['spend', 'impressions', 'reach', 'cpm', 'frequency'],
    result: 'reach', trend: 'impressions', columns: ['spend', 'impressions', 'reach', 'cpm', 'frequency'], creative: ['spend', 'impressions', 'cpm']},
  traffic: {label: 'Traffic', kpis: ['spend', 'clicks', 'ctr', 'cpc', 'lpv', 'costLpv'],
    result: 'clicks', trend: 'clicks', columns: ['spend', 'clicks', 'ctr', 'cpc', 'lpv', 'costLpv'], creative: ['spend', 'ctr', 'cpc']},
  conversions: {label: 'Conversions', kpis: ['spend', 'conversions', 'cpa', 'convRate', 'clicks', 'cpc'],
    result: 'conversions', trend: 'conversions', columns: ['spend', 'clicks', 'conversions', 'cpa', 'convRate'], creative: ['spend', 'ctr', 'conversions']},
  video: {label: 'YouTube / Video', kpis: ['spend', 'publicViews', 'views', 'cpv', 'viewRate', 'impressions', 'cpm'],
    result: 'views', trend: 'views', columns: ['spend', 'impressions', 'publicViews', 'views', 'cpv', 'viewRate'], creative: ['spend', 'views', 'cpv']},
  sales: {label: 'Sales', kpis: ['spend', 'revenue', 'roas', 'conversions', 'cpa', 'aov'],
    result: 'revenue', trend: 'revenue', columns: ['spend', 'conversions', 'revenue', 'roas', 'cpa'], creative: ['spend', 'conversions', 'roas']},
};
