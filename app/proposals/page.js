import {notFound} from 'next/navigation';
import {identity} from '../../lib/auth';
import db from '../../lib/db.mjs';
import SharedProposal from './SharedProposal';
import ProposalBuilder from './ProposalBuilder';
import './proposals.css';

export const metadata = {title: 'Ads Proposals', robots: {index:false, follow:false}, referrer: 'no-referrer'};
export const dynamic = 'force-dynamic';

export default async function Proposals({searchParams}) {
  const {id, share: token, invalid} = await searchParams;
  if (typeof token === 'string') return <SharedProposal token={token} invalid={invalid}/>;
  if (!(await identity())?.admin) notFound();
  const {rows} = await db.query("SELECT id::text, data->>'title' AS title, data->>'artist' AS artist FROM ads_proposals ORDER BY updated_at DESC");
  const selected = rows.some(proposal => proposal.id === id)
    ? (await db.query('SELECT data FROM ads_proposals WHERE id=$1', [id])).rows[0]?.data
    : null;
  const share = selected
    ? (await db.query(`SELECT token, accepted_by AS "acceptedBy", accepted_at::text AS "acceptedAt"
        FROM ads_proposal_shares WHERE proposal_id=$1 AND revoked_at IS NULL`, [id])).rows[0] ?? null
    : null;
  return <>
    <div className="intro proposal-heading">
      <div><a href="/">← Release reports</a><h1>Ads Proposals</h1></div>
      <a className="button secondary" href="/proposals">New proposal</a>
    </div>
    {rows.length > 0 && <nav className="proposal-drafts" aria-label="Saved proposals">
      {rows.map(proposal => <a key={proposal.id} href={'/proposals?id=' + proposal.id}
        aria-current={proposal.id === id ? 'page' : undefined}>{proposal.artist} · {proposal.title}</a>)}
    </nav>}
    <ProposalBuilder key={selected ? id : 'new'} initial={selected} share={share} proposalId={selected ? id : null}
      brand={process.env.BRAND_NAME || 'Pulsar Agency'}/>
  </>;
}
