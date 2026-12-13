import {notFound} from 'next/navigation';
import {identity} from '../../lib/auth';
import db from '../../lib/db.mjs';
import {updateAdmin} from '../actions';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  if (!(await identity())?.admin) notFound();
  if (!process.env.DATABASE_URL) return <p>Connect Postgres to manage live reports.</p>;
  const [releases, campaigns, clients, grants, listenSummary, listenTotal] = await Promise.all([
    db.query('SELECT * FROM releases ORDER BY id DESC'),
    db.query('SELECT c.*, a.name AS account FROM campaigns c JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id) ORDER BY c.release_id NULLS FIRST,c.name'),
    db.query('SELECT email FROM clients ORDER BY email'),
    db.query('SELECT email,release_id,artist,title FROM release_access JOIN releases ON id=release_id ORDER BY email,title'),
    db.query(`SELECT track_uri, MAX(track_title) AS track_title, COUNT(*)::bigint AS qualified_plays,
      MAX(qualified_at) AS last_play FROM qualified_listens GROUP BY track_uri ORDER BY COUNT(*) DESC, MAX(qualified_at) DESC`),
    db.query('SELECT COUNT(*)::bigint AS total FROM qualified_listens'),
  ]);
  const releaseOptions = releases.rows.map(r => <option key={r.id} value={r.id}>{r.artist} / {r.title}</option>);
  return <><div className="intro"><a href="/">← Reports</a><h1>Manage reports</h1>
      <p><a href="/listen">Open the listen page with the admin-only 30-second counter</a></p>
    </div>
    <section className="panel">
      <div className="head-row"><h2>Qualified Spotify listens</h2><strong>{Number(listenTotal.rows[0]?.total || 0).toLocaleString()} total</strong></div>
      <p>Counts playback sessions observed in the embedded player after 30 seconds. Spotify reports official stream totals separately.</p>
      {!listenSummary.rows.length ? <p>No qualified listens recorded yet.</p> : <div className="scroller">
        <table>
          <thead><tr><th scope="col">Track</th><th scope="col">Qualified listens</th><th scope="col">Last qualified listen</th></tr></thead>
          <tbody>{listenSummary.rows.map((track) => <tr key={track.track_uri}>
            <th scope="row"><a href={'https://open.spotify.com/track/' + track.track_uri.split(':').at(-1)} target="_blank" rel="noreferrer">{track.track_title || 'Spotify track'}</a></th>
            <td>{Number(track.qualified_plays).toLocaleString()}</td>
            <td>{new Date(track.last_play).toLocaleString('en-US', {timeZone: 'America/Mexico_City'})}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
    <div className="admin-grid">
      <form className="panel fields" action={updateAdmin}><h2>Create release</h2>
        <label>Artist<input name="artist" required maxLength={160}/></label>
        <label>Release title<input name="title" required maxLength={160}/></label>
        <button name="action" value="release">Create release</button>
      </form>
      <form className="panel fields" action={updateAdmin}><h2>Set client login</h2>
        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
        <button name="action" value="client">Save client</button>
      </form>
      <form className="panel fields" action={updateAdmin}><h2>Assign campaign</h2>
        <label>Campaign<select name="campaign" required>{campaigns.rows.map(c => {
          const key = [c.platform,c.account_id,c.id].join(':');
          return <option key={key} value={key}>{c.name} · {c.account} · {c.release_id ? 'Assigned' : 'Unassigned'}</option>;
        })}</select></label>
        <label>Release<select name="release"><option value="">Unassigned</option>{releaseOptions}</select></label>
        <button name="action" value="campaign" disabled={!campaigns.rows.length}>Save assignment</button>
      </form>
      <form className="panel fields" action={updateAdmin}><h2>Grant release access</h2>
        <label>Client<select name="email" required>{clients.rows.map(c => <option key={c.email}>{c.email}</option>)}</select></label>
        <label>Release<select name="release" required>{releaseOptions}</select></label>
        <button name="action" value="grant" disabled={!clients.rows.length || !releases.rows.length}>Grant access</button>
      </form>
    </div>
    <section className="panel"><h2>Edit releases</h2>
      {!releases.rows.length && <p>No releases yet.</p>}
      {releases.rows.map(r => <div className="release-edit" key={r.id}>
        <form className="edit-row" action={updateAdmin}>
          <input type="hidden" name="release" value={r.id}/>
          <input name="artist" defaultValue={r.artist} required maxLength={160} aria-label="Artist"/>
          <input name="title" defaultValue={r.title} required maxLength={160} aria-label="Release title"/>
          <button name="action" value="edit-release">Save</button>
        </form>
        <div className="assigned"><small>Assigned campaigns</small>
          {!campaigns.rows.some(c => c.release_id === r.id) && <p>No campaigns assigned.</p>}
          {campaigns.rows.filter(c => c.release_id === r.id).map(c => {
            const key = [c.platform,c.account_id,c.id].join(':');
            return <form className="access-row" key={key} action={updateAdmin}>
              <span>{c.name} · {c.account}</span><input type="hidden" name="campaign" value={key}/>
              <input type="hidden" name="release" value=""/>
              <button className="secondary" name="action" value="campaign">Remove</button></form>;
          })}</div>
      </div>)}
    </section>
    <section className="panel"><h2>Client access</h2>
      {!grants.rows.length && <p>No clients have access to a release yet.</p>}
      {grants.rows.map(g => <form className="access-row" key={g.email + g.release_id} action={updateAdmin}>
        <span>{g.email} · {g.artist} / {g.title}</span><input type="hidden" name="email" value={g.email}/>
        <input type="hidden" name="release" value={g.release_id}/><button className="secondary" name="action" value="revoke">Revoke</button>
      </form>)}
    </section>
  </>;
}
