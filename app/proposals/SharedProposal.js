import {notFound, redirect} from 'next/navigation';
import db from '../../lib/db.mjs';
import ProposalPreview from './ProposalPreview';

export default async function SharedProposal({token, invalid}) {
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();
  const {rows: [share]} = await db.query(
    'SELECT data, accepted_at, accepted_by FROM ads_proposal_shares WHERE token=$1 AND revoked_at IS NULL',
    [token],
  );
  if (!share) notFound();

  async function accept(formData) {
    'use server';
    const name = formData.get('name');
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 150) {
      redirect('/proposals?share=' + token + '&invalid=1');
    }
    await db.query(`UPDATE ads_proposal_shares SET accepted_at=now(), accepted_by=$2
      WHERE token=$1 AND revoked_at IS NULL AND accepted_at IS NULL`, [token, name.trim()]);
    redirect('/proposals?share=' + token);
  }

  return <>
    <ProposalPreview proposal={share.data} brand={process.env.BRAND_NAME || 'Pulsar Agency'}/>
    <section className="panel proposal-controls">
      <h2>Proposal approval</h2>
      {share.accepted_at ? <p role="status">Accepted by {share.accepted_by}. Thank you.</p> :
        <form className="fields" action={accept}>
          <p>Enter your name to record your approval of this media plan.</p>
          {invalid === "1" && <p role="alert">Enter a name up to 150 characters.</p>}
          <label>Your name<input name="name" autoComplete="name" required maxLength={150} pattern=".*\S.*"/></label>
          <button type="submit">Accept Proposal</button>
        </form>}
    </section>
  </>;
}
