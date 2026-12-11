import {allocation, cents, isResultsRange} from '../../lib/proposals';

export const lineFields = [['territory','Territory'],['platform','Platform'],['phase','Phase'],['format','Format'],['kpi','KPI'],['budget','Budget']];
const number = new Intl.NumberFormat('en');

export default function ProposalPreview({proposal, brand}) {
  const hasEstimates = proposal.lines.some(line => line.kpi?.trim() && isResultsRange(line.resultsMin, line.resultsMax));
  const allocated = proposal.lines.reduce((sum, line) => sum + (cents(line.budget) ?? 0), 0);
  const total = cents(proposal.budget) ?? 0;
  const remaining = total - allocated;
  const formatter = new Intl.NumberFormat('en', {style:'currency', currency:proposal.currency, currencyDisplay:'code'});
  const money = amount => formatter.format(amount / 100);
  return <article className="proposal-preview panel">
      <div className="proposal-preview-head">
        <div className="proposal-brand">
          <span className="proposal-wordmark"><span aria-hidden="true">✦</span>{brand}</span>
          <span className="proposal-document-type">Advertising proposal</span>
        </div>
        <h1>{proposal.title || 'Untitled proposal'}</h1>
        <p>{[proposal.artist, [proposal.start, proposal.end].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}</p>
      </div>
      {proposal.objective && <section><h2>Campaign strategy</h2><p className="proposal-copy">{proposal.objective}</p></section>}
      <section className="proposal-media"><h2>Media plan</h2>
        <dl className="proposal-budget-summary">
          <div><dt>Total budget</dt><dd>{money(total)}</dd></div>
          <div><dt>Allocated media</dt><dd>{money(allocated)}</dd></div>
          <div data-over={remaining < 0}><dt>{remaining < 0 ? 'Over budget' : 'Unallocated'}</dt><dd>{money(Math.abs(remaining))}</dd></div>
        </dl>
        {proposal.lines.length ? <div className="scroller" role="region" aria-label="Media plan budget lines" tabIndex={0}><table><thead><tr>
          {lineFields.map(([key,label]) => <th key={key} scope="col">{label}</th>)}
          {hasEstimates && <th scope="col">Estimated results</th>}
        </tr></thead><tbody>{proposal.lines.map((line,index) => <tr key={index}>
          {lineFields.map(([key]) => <td key={key}>{key === 'budget' ? money(cents(line.budget) ?? 0) : line[key] || '—'}</td>)}
          {hasEstimates && <td>{line.kpi?.trim() && isResultsRange(line.resultsMin, line.resultsMax)
            ? `${number.format(Number(line.resultsMin))}–${number.format(Number(line.resultsMax))}` : '—'}</td>}
        </tr>)}</tbody></table></div> : <p>No media allocations yet.</p>}
        {proposal.lines.length > 0 && <p className="proposal-table-hint"><small>Swipe the table to see all budget columns.</small></p>}
        {hasEstimates && <p><small>Estimated results are planning forecasts. Actual delivery may vary.</small></p>}
      </section>
      {proposal.lines.length > 0 && <div className="proposal-splits">
        {lineFields.slice(0,3).map(([key,label]) => <section key={key}><h2>By {label.toLowerCase()}</h2>
          <dl>{allocation(proposal.lines,key).map(([name,amount]) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}</dl>
        </section>)}
      </div>}
    </article>;
}
