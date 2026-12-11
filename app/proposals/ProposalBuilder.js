'use client';

import {useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {allocation, cents, currencies} from '../../lib/proposals';
import {saveProposal} from './actions';

const empty = {title:'', artist:'', objective:'', currency:'USD', budget:'', start:'', end:'', lines:[]};
const emptyLine = {territory:'', platform:'', phase:'', format:'', kpi:'', budget:''};
const lineFields = [['territory','Territory'],['platform','Platform'],['phase','Phase'],['format','Format'],['kpi','KPI'],['budget','Budget']];
const moneyProps = {inputMode:'decimal', pattern:'[0-9]{1,9}([.][0-9]{1,2})?', maxLength:12};

export default function ProposalBuilder({initial, proposalId, brand}) {
  const router = useRouter();
  const [proposal, setProposal] = useState(initial ?? empty);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('');
  const [pending, startTransition] = useTransition();
  const [nextKey, setNextKey] = useState(initial?.lines.length ?? 0);
  const [keys, setKeys] = useState(() => (initial?.lines ?? []).map((_, index) => index));
  const allocated = proposal.lines.reduce((sum, line) => sum + (cents(line.budget) ?? 0), 0);
  const remaining = (cents(proposal.budget) ?? 0) - allocated;
  const formatter = new Intl.NumberFormat('en', {style:'currency', currency:proposal.currency, currencyDisplay:'code'});
  const money = amount => formatter.format(amount / 100);
  const update = (key, value) => setProposal(current => ({...current, [key]:value}));
  const changeLine = (index, field, value) => setProposal(current => ({
    ...current, lines:current.lines.map((line, i) => i === index ? {...line,[field]:value} : line),
  }));
  const addLine = () => {
    setKeys(current => [...current, nextKey]);
    setNextKey(current => current + 1);
    setProposal(current => ({...current, lines:[...current.lines, {...emptyLine}]}));
  };
  const removeLine = index => {
    setKeys(current => current.filter((_, i) => i !== index));
    setProposal(current => ({...current, lines:current.lines.filter((_, i) => i !== index)}));
  };
  function save(event) {
    event.preventDefault();
    setStatus('');
    startTransition(async () => {
      try {
        const result = await saveProposal(proposalId, proposal);
        if (result.error) return setStatus(result.error);
        setStatus('Proposal saved.');
        if (result.id !== proposalId) router.replace('/proposals?id=' + result.id);
        else router.refresh();
      } catch {
        setStatus('Could not save the proposal. Please try again.');
      }
    });
  }
  return <>
    <div className="toolbar proposal-controls">
      <button type="button" className={preview ? 'secondary' : ''} aria-pressed={!preview} onClick={() => setPreview(false)}>Budget builder</button>
      <button type="button" className={preview ? '' : 'secondary'} aria-pressed={preview} onClick={() => setPreview(true)}>Client preview</button>
      {preview && <button type="button" className="secondary" onClick={() => window.print()}>Print / Save as PDF</button>}
    </div>
    {preview ? <article className="proposal-preview panel">
      <div className="proposal-preview-head">
        <span className="eyebrow">{brand} · Advertising proposal</span>
        <h1>{proposal.title || 'Untitled proposal'}</h1>
        <p>{[proposal.artist, [proposal.start, proposal.end].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}</p>
      </div>
      {proposal.objective && <section><h2>Campaign strategy</h2><p className="proposal-copy">{proposal.objective}</p></section>}
      <section><h2>Media budget</h2><strong className="proposal-total">{money(cents(proposal.budget) ?? 0)}</strong>
        {remaining !== 0 && <p>{remaining < 0 ? 'Over budget' : 'Available to allocate'} · {money(Math.abs(remaining))}</p>}
        {proposal.lines.length ? <div className="scroller"><table><thead><tr>
          {lineFields.map(([key,label]) => <th key={key} scope="col">{label}</th>)}
        </tr></thead><tbody>{proposal.lines.map((line,index) => <tr key={keys[index]}>
          {lineFields.map(([key]) => <td key={key}>{key === 'budget' ? money(cents(line.budget) ?? 0) : line[key] || '—'}</td>)}
        </tr>)}</tbody></table></div> : <p>No media allocations yet.</p>}
      </section>
      {proposal.lines.length > 0 && <div className="proposal-splits">
        {lineFields.slice(0,3).map(([key,label]) => <section key={key}><h2>By {label.toLowerCase()}</h2>
          <dl>{allocation(proposal.lines,key).map(([name,amount]) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}</dl>
        </section>)}
      </div>}
    </article> : <form onSubmit={save}>
      <section className="panel fields">
        <h2>Campaign details</h2>
        <div className="proposal-fields">
          {[['artist','Artist'],['title','Proposal title'],['start','Start date','date'],['end','End date','date']].map(([key,label,type]) =>
            <label key={key}>{label}<input required maxLength={150} type={type ?? 'text'} value={proposal[key]} onChange={e => update(key,e.target.value)}/></label>)}
          <label>Currency<select value={proposal.currency} onChange={e => update('currency',e.target.value)}>{currencies.map(code => <option key={code}>{code}</option>)}</select></label>
          <label>Total budget<input required {...moneyProps} value={proposal.budget} onChange={e => update('budget',e.target.value)}/></label>
        </div>
        <label>Campaign strategy<textarea rows={4} maxLength={2000} value={proposal.objective} onChange={e => update('objective',e.target.value)}/></label>
      </section>
      <section className="panel">
        <div className="head-row"><h2>Budget allocation</h2><button type="button" className="secondary" disabled={keys.length >= 60} onClick={addLine}>Add budget line</button></div>
        {proposal.lines.length === 0 && <p>Add a line for each territory, platform, and campaign phase.</p>}
        {proposal.lines.map((line,index) => <fieldset className="proposal-line" key={keys[index]}>
          <legend>Budget line {index + 1}</legend>
          <div className="proposal-fields">{lineFields.map(([key,label]) => <label key={key}>{label}<input
            {...(key === 'budget' ? moneyProps : {maxLength:100})} required={['territory','platform','phase','budget'].includes(key)}
            value={line[key]} onChange={e => changeLine(index,key,e.target.value)}/></label>)}</div>
          <button type="button" className="secondary" onClick={() => removeLine(index)}>Remove line {index + 1}</button>
        </fieldset>)}
        <p aria-live="polite">Allocated {money(allocated)} · {remaining < 0 ? 'Over budget' : 'Unallocated'} {money(Math.abs(remaining))}</p>
      </section>
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save proposal'}</button>
      <p role="status">{status}</p>
    </form>}
  </>;
}
