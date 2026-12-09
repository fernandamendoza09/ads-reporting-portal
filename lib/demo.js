import {objectiveOf} from './metrics';

export const release = {artist: 'Iris Vale', title: 'After the Signal'};
const accounts = [
  {id: 'us', account: 'United States', currency: 'USD', cpm: 5.2, campaigns: [
    ['US · Release traffic', 'OUTCOME_TRAFFIC'], ['US · Engaged fans', 'OUTCOME_LEADS'],
    ['US · Brand reach', 'OUTCOME_AWARENESS'], ['US · Merch store', 'OUTCOME_SALES']]},
  {id: 'mx', account: 'Mexico', currency: 'MXN', cpm: 38, campaigns: [
    ['MX · Release traffic', 'OUTCOME_TRAFFIC'], ['MX · Discovery', 'OUTCOME_AWARENESS'],
    ['MX · Fan signups', 'OUTCOME_LEADS'], ['MX · Merch store', 'OUTCOME_SALES']]},
];
const days = Array.from({length: 28}, (_, day) => {
  const d = new Date(Date.UTC(2026, 10, 10 + day));
  return d.toISOString().slice(0, 10);
});
const PLATFORMS = [['facebook', .38], ['instagram', .47], ['audience_network', .06], ['messenger', .09]];
const palette = ['#d6f76f', '#7cc4ff', '#ff9f7a', '#c59bff', '#ffd166', '#6ee7b7'];
const art = (label, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
  `<stop offset="0" stop-color="${palette[i % 6]}"/><stop offset="1" stop-color="#1a201d"/></linearGradient></defs>` +
  `<rect width="320" height="320" fill="url(#g)"/><circle cx="160" cy="150" r="${50 + (i * 13) % 40}" fill="none" stroke="#111413" stroke-width="10" opacity=".6"/>` +
  `<text x="20" y="295" font-family="sans-serif" font-size="22" font-weight="700" fill="#111413">${label}</text></svg>`);
const FORMATS = ['Video', 'Image', 'Carousel'];
const CREATIVES = ['Lyric teaser', 'Studio session', 'Cover art', 'Tour poster', 'Fan reactions'];

export const demoRows = [];
export const demoPlatformRows = [];
export const demoCreativeRows = [];
export const demoDemographicRows = [];
const AGES = [['18-24', .22], ['25-34', .34], ['35-44', .22], ['45-54', .13], ['55-64', .06], ['65+', .03]];
const GENDERS = [['female', .54], ['male', .43], ['unknown', .03]];
accounts.forEach(({id, account, currency, cpm, campaigns}) => campaigns.forEach(([campaign, rawObjective], index) => {
  const objective = objectiveOf(rawObjective);
  const campaign_id = id + index;
  const base = {platform: 'meta', account_id: id, account, currency, campaign_id, campaign, objective};
  const ck = 'meta:' + id + ':' + campaign_id;
  const rate = {traffic: .036, awareness: .011, conversions: .028, sales: .019}[objective];
  const adCount = 3;
  days.forEach((day, d) => {
    const wave = 1 + .25 * Math.sin((d + index) / 2.2) + ((d * 17 + index * 41) % 11) / 40;
    const impressions = Math.round((3000 + d * 120) * wave * (objective === 'awareness' ? 2.4 : 1));
    const clicks = Math.floor(impressions * rate * (1 + ((d * 7) % 5) / 25));
    const conversions = objective === 'conversions' ? Math.floor(clicks * .13) : objective === 'sales' ? Math.floor(clicks * .055) : 0;
    const spend = +(impressions / 1000 * cpm * (objective === 'awareness' ? .7 : 1)).toFixed(2);
    const aov = id === 'us' ? 38 : 690;
    const revenue = objective === 'sales' ? +(conversions * aov * (.9 + (d % 4) / 10)).toFixed(2) : 0;
    demoRows.push({...base, day, spend, impressions, reach: Math.floor(impressions * (objective === 'awareness' ? .72 : .58)),
      clicks, lpv: Math.floor(clicks * .83), conversions, revenue});
    PLATFORMS.forEach(([publisher, share], p) => demoPlatformRows.push({ck, currency, day, publisher,
      spend: +(spend * share).toFixed(2), impressions: Math.floor(impressions * share),
      clicks: Math.floor(clicks * share * (p === 1 ? 1.15 : p === 2 ? .5 : .9))}));
    AGES.forEach(([age, a], i) => GENDERS.forEach(([gender, g]) => demoDemographicRows.push({ck, currency, day, age, gender,
      spend: +(spend * a * g).toFixed(2), impressions: Math.floor(impressions * a * g),
      clicks: Math.floor(clicks * a * g * (gender === 'female' ? 1.1 : .9) * (1 + (i % 3) / 10))})));
    for (let a = 0; a < adCount; a++) {
      const w = [.5, .32, .18][a] * (a === 1 && d > 14 ? 1.4 : 1);
      const ad = id + index + '-' + a;
      const name = CREATIVES[(index + a * 2) % 5];
      demoCreativeRows.push({ck, currency, day, ad_id: ad, ad: name + ' v' + (a + 1), format: FORMATS[a % 3],
        thumb: art(name, index * 3 + a), objective,
        spend: +(spend * w).toFixed(2), impressions: Math.floor(impressions * w),
        clicks: Math.floor(clicks * w * [1, 1.3, .7][a]), lpv: Math.floor(clicks * w * .8),
        conversions: Math.floor(conversions * w * [1, 1.2, .6][a]), revenue: +(revenue * w * [1, 1.2, .6][a]).toFixed(2)});
    }
  });
}));
