export const currencies = ['USD', 'MXN', 'EUR', 'GBP', 'CAD', 'AUD', 'BRL'];

export function cents(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function allocation(lines, field) {
  const totals = new Map();
  for (const row of lines) {
    if (row[field]) totals.set(row[field], (totals.get(row[field]) ?? 0) + (cents(row.budget) ?? 0));
  }
  return [...totals].sort((a, b) => b[1] - a[1]);
}

export function isResultsRange(min, max) {
  const whole = value => typeof value === 'string' && /^\d{1,12}$/.test(value);
  return whole(min) && whole(max) && Number(min) <= Number(max);
}

export function validateProposal(input) {
  const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const date = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const parsed = new Date(value);
    return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value ? value : '';
  };
  const proposal = {
    title: clean(input?.title, 150), artist: clean(input?.artist, 150),
    objective: clean(input?.objective, 2000), currency: clean(input?.currency, 3),
    budget: clean(input?.budget, 12), start: date(input?.start), end: date(input?.end),
  };
  if (!proposal.title || !proposal.artist || !currencies.includes(proposal.currency) ||
      !(cents(proposal.budget) > 0) || !proposal.start || !proposal.end || proposal.start > proposal.end) {
    throw new Error('Enter an artist, proposal title, positive budget, and valid campaign dates.');
  }
  if (!Array.isArray(input.lines) || input.lines.length > 60) throw new Error('Use up to 60 budget lines.');
  proposal.lines = input.lines.map(line => ({
    territory: clean(line?.territory, 100), platform: clean(line?.platform, 80), phase: clean(line?.phase, 80),
    format: clean(line?.format, 100), kpi: clean(line?.kpi, 100), budget: clean(line?.budget, 12),
    resultsMin: typeof line?.resultsMin === 'string' ? line.resultsMin.trim() : '',
    resultsMax: typeof line?.resultsMax === 'string' ? line.resultsMax.trim() : '',
  }));
  if (proposal.lines.some(row => !row.territory || !row.platform || !row.phase || !(cents(row.budget) > 0))) {
    throw new Error('Each line needs a territory, platform, phase, and positive budget.');
  }
  for (const [index, row] of proposal.lines.entries()) {
    if (!row.resultsMin && !row.resultsMax) continue;
    if (!row.kpi || !isResultsRange(row.resultsMin, row.resultsMax)) {
      throw new Error(`Budget line ${index + 1} needs a KPI and two whole-number estimates, with the low estimate at or below the high estimate.`);
    }
  }
  return proposal;
}
