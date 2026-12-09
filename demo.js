export const release = {artist: 'Iris Vale', title: 'After the Signal'};
const accounts = [
  {id: 'us', account: 'United States', currency: 'USD', campaigns: ['US · Release traffic', 'US · Engaged fans']},
  {id: 'mx', account: 'Mexico', currency: 'MXN', campaigns: ['MX · Release traffic', 'MX · Discovery']},
];
export const demoRows = accounts.flatMap(({id, account, currency, campaigns}) =>
  campaigns.flatMap((campaign, index) => Array.from({length: 14}, (_, day) => {
    const campaign_id = id + index;
    const impressions = 3200 + day * 240 + ((day * 17 + index * 41) % 11) * 410;
    const clicks = Math.floor(impressions * (index ? .041 : .032));
    return {account_id: id, account, currency, campaign_id, campaign,
      day: '2026-11-' + String(day + 13).padStart(2, '0'),
      spend: +(clicks * (id === 'us' ? .16 : 1.25)).toFixed(2),
      impressions, clicks, lpv: Math.floor(clicks * .83)};
  }))
);
