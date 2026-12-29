import {notFound} from 'next/navigation';
import {identity} from '../../lib/auth';
import {initOps} from '../../lib/operations.mjs';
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
  await initOps(db);
  const {rows} = await db.query(`
    SELECT p.id::text, p.data->>'title' AS title, p.data->>'artist' AS artist,
      EXISTS (SELECT 1 FROM agency_reviews v WHERE v.proposal_id=p.id AND v.status='Approved' AND v.snapshot=p.data) OR EXISTS (
        SELECT 1 FROM ads_proposal_shares s
        WHERE s.proposal_id=p.id AND s.accepted_at IS NOT NULL AND s.data=p.data
      ) AS approved
    FROM ads_proposals p ORDER BY p.updated_at DESC
  `);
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
      <a className="button secondary" href="/operations">Request client review</a><a className="button secondary" href="/proposals">New proposal</a>
    </div>
    {rows.length > 0 && <nav className="proposal-drafts" aria-label="Saved proposals">
      {rows.map(proposal => <a key={proposal.id} href={'/proposals?id=' + proposal.id}
        aria-current={proposal.id === id ? 'page' : undefined}><span>{proposal.artist} · {proposal.title}</span>
        {proposal.approved && <span className="proposal-approved">Approved</span>}
      </a>)}
    </nav>}
    <ProposalBuilder key={selected ? id : 'new'} initial={selected} share={share} proposalId={selected ? id : null}
      brand={process.env.BRAND_NAME || 'Pulsar Agency'}/>
  </>;
}
