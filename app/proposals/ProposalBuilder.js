'use client';

import {useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {cents, currencies} from '../../lib/proposals';
import {saveProposal, createShare, revokeShare} from './actions';
import ProposalPreview, {lineFields} from './ProposalPreview';

const empty = {title:'', artist:'', objective:'', currency:'USD', budget:'', start:'', end:'', lines:[]};
const emptyLine = {territory:'', platform:'', phase:'', format:'', kpi:'', budget:'', resultsMin:'', resultsMax:''};
const countProps = {inputMode:'numeric', pattern:'[0-9]{1,12}', maxLength:12};
const moneyProps = {inputMode:'decimal', pattern:'[0-9]{1,9}([.][0-9]{1,2})?', maxLength:12};

export default function ProposalBuilder({initial, proposalId, brand, share}) {
  const router = useRouter();
  const [proposal, setProposal] = useState(initial ?? empty);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('');
  const [pending, startTransition] = useTransition();
  const [nextKey, setNextKey] = useState(initial?.lines.length ?? 0);
  const [keys, setKeys] = useState(() => (initial?.lines ?? []).map((_, index) => index));
  const allocated = proposal.lines.reduce((sum, line) => sum + (cents(line.budget) ?? 0), 0);
  const total = cents(proposal.budget) ?? 0;
  const remaining = total - allocated;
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
  const [shareStatus, setShareStatus] = useState('');
  const [sharePending, startShare] = useTransition();
  function changeShare(action, value) {
    setShareStatus('');
    startShare(async () => {
      try {
        const result = await action(value);
        if (result.error) return setShareStatus(result.error);
        router.refresh();
      } catch {
        setShareStatus('Could not update the client link. Please try again.');
      }
    });
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL('/proposals?share=' + share.token, window.location.origin).href);
      setShareStatus('Client link copied.');
    } catch {
      setShareStatus('Open the client view and copy its address.');
    }
  }
  return <>
    <div className="toolbar proposal-controls">
      <button type="button" className={preview ? 'secondary' : ''} aria-pressed={!preview} onClick={() => setPreview(false)}>Budget builder</button>
      <button type="button" className={preview ? '' : 'secondary'} aria-pressed={preview} onClick={() => setPreview(true)}>Client preview</button>
      {preview && <button type="button" className="secondary" onClick={() => window.print()}>Print / Save as PDF</button>}
    </div>
    <section className="panel proposal-controls" aria-label="Client sharing">
      <h2>Client sharing</h2>
      {share ? <>
        <p>{share.acceptedAt ? `Accepted by ${share.acceptedBy} on ${new Intl.DateTimeFormat('en', {dateStyle:'medium', timeZone:'America/Mexico_City'}).format(new Date(share.acceptedAt))}.` : 'Awaiting client acceptance.'}</p>
        <div className="toolbar">
          <button type="button" onClick={copyLink}>Copy client link</button>
          <a className="button secondary" target="_blank" rel="noreferrer" href={'/proposals?share=' + share.token}>Open client view</a>
          <button type="button" className="secondary" disabled={sharePending} onClick={() => changeShare(revokeShare, share.token)}>Revoke link</button>
        </div>
        <p><small>This link shows the saved version from when it was created. To share edits, save the proposal and create a new link after revoking this one.</small></p>
      </> : <>
        <p>{proposalId ? 'Anyone with the link can view and accept a copy of the last saved version.' : 'Save the proposal to create a client link.'}</p>
        {proposalId && <button type="button" disabled={sharePending || pending} onClick={() => changeShare(createShare, proposalId)}>Create client link</button>}
      </>}
      <p role="status">{shareStatus}</p>
    </section>
    {preview ? <ProposalPreview proposal={proposal} brand={brand}/> : <form onSubmit={save}>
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
            value={line[key]} onChange={e => changeLine(index,key,e.target.value)}/></label>)}
            <label>Estimated results · low<input {...countProps} value={line.resultsMin ?? ''}
              onChange={e => changeLine(index,'resultsMin',e.target.value)}/></label>
            <label>Estimated results · high<input {...countProps} value={line.resultsMax ?? ''}
              onChange={e => changeLine(index,'resultsMax',e.target.value)}/></label>
          </div>
          <button type="button" className="secondary" onClick={() => removeLine(index)}>Remove line {index + 1}</button>
        </fieldset>)}
        <dl className="proposal-budget-summary" aria-live="polite">
          <div><dt>Total budget</dt><dd>{money(total)}</dd></div>
          <div><dt>Allocated media</dt><dd>{money(allocated)}</dd></div>
          <div data-over={remaining < 0}><dt>{remaining < 0 ? 'Over budget' : 'Unallocated'}</dt><dd>{money(Math.abs(remaining))}</dd></div>
        </dl>
      </section>
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save proposal'}</button>
      <p role="status">{status}</p>
    </form>}
  </>;
}
