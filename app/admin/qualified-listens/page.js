import {notFound} from 'next/navigation';
import {identity} from '../../../lib/auth';
import db from '../../../lib/db.mjs';

export const dynamic = 'force-dynamic';

const formatDate = (value) => value
  ? new Date(value).toLocaleString('en-US', {timeZone: 'America/Mexico_City'})
  : '—';

export default async function QualifiedListensPage() {
  if (!(await identity())?.admin) notFound();
  if (!process.env.DATABASE_URL) return <p>Connect Postgres to view qualified listens.</p>;

  const [artistSummary, trackSummary, playlistSummary, total] = await Promise.all([
    db.query("SELECT COALESCE(NULLIF(artist_name, ''), 'Unassigned artist') AS artist_name, COUNT(*)::bigint AS qualified_listens, COUNT(DISTINCT track_uri) FILTER (WHERE track_uri LIKE 'spotify:track:%')::int AS tracks, MAX(qualified_at) AS last_listen FROM qualified_listens GROUP BY COALESCE(NULLIF(artist_name, ''), 'Unassigned artist') ORDER BY COUNT(*) DESC, artist_name"),
    db.query("SELECT COALESCE(NULLIF(artist_name, ''), 'Unassigned artist') AS artist_name, track_uri, MAX(track_title) AS track_title, COUNT(*)::bigint AS qualified_listens, MAX(qualified_at) AS last_listen FROM qualified_listens WHERE track_uri LIKE 'spotify:track:%' GROUP BY COALESCE(NULLIF(artist_name, ''), 'Unassigned artist'), track_uri ORDER BY artist_name, COUNT(*) DESC, last_listen DESC"),
    db.query("SELECT COALESCE(NULLIF(artist_name, ''), 'Unassigned artist') AS artist_name, track_uri, MAX(track_title) AS track_title, COUNT(*)::bigint AS qualified_listens, MAX(qualified_at) AS last_listen FROM qualified_listens WHERE track_uri LIKE 'spotify:playlist:%' GROUP BY COALESCE(NULLIF(artist_name, ''), 'Unassigned artist'), track_uri ORDER BY artist_name, COUNT(*) DESC"),
    db.query('SELECT COUNT(*)::bigint AS total FROM qualified_listens'),
  ]);

  return <>
    <div className="intro">
      <a href="/admin">← Manage reports</a>
      <h1>Qualified Spotify listens</h1>
      <p>Playback sessions counted after 30 seconds of active playback in the embedded player. Playlist sessions are included in the total.</p>
      <strong>{Number(total.rows[0]?.total || 0).toLocaleString()} total qualified listens</strong>
    </div>

    <section className="panel">
      <h2>By artist</h2>
      {!artistSummary.rows.length ? <p>No qualified listens have been recorded yet.</p> : <div className="scroller">
        <table>
          <thead><tr><th scope="col">Campaign artist</th><th scope="col">Qualified listens</th><th scope="col">Tracks</th><th scope="col">Last listen</th></tr></thead>
          <tbody>{artistSummary.rows.map((artist) => <tr key={artist.artist_name}>
            <th scope="row">{artist.artist_name}</th>
            <td>{Number(artist.qualified_listens).toLocaleString()}</td>
            <td>{Number(artist.tracks).toLocaleString()}</td>
            <td>{formatDate(artist.last_listen)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>

    <section className="panel">
      <h2>By playlist</h2>
      {!playlistSummary.rows.length ? <p>No playlist sessions have been recorded yet.</p> : <div className="scroller">
        <table>
          <thead><tr><th scope="col">Campaign artist</th><th scope="col">Playlist</th><th scope="col">Qualified sessions</th><th scope="col">Last listen</th></tr></thead>
          <tbody>{playlistSummary.rows.map((playlist) => <tr key={playlist.artist_name + ':' + playlist.track_uri}>
            <td>{playlist.artist_name}</td>
            <th scope="row"><a href={'https://open.spotify.com/playlist/' + playlist.track_uri.split(':').at(-1)} target="_blank" rel="noreferrer">{playlist.track_title || 'Spotify playlist'}</a></th>
            <td>{Number(playlist.qualified_listens).toLocaleString()}</td>
            <td>{formatDate(playlist.last_listen)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p>Playlist sessions may include more than one song. They are counted here when Spotify supplies the playlist ID.</p>
    </section>

    <section className="panel">
      <h2>By track</h2>
      {!trackSummary.rows.length ? <p>Track counts will appear here after a listener plays for 30 seconds on the listen page.</p> : <div className="scroller">
        <table>
          <thead><tr><th scope="col">Artist</th><th scope="col">Track</th><th scope="col">Qualified listens</th><th scope="col">Last listen</th></tr></thead>
          <tbody>{trackSummary.rows.map((track) => <tr key={track.artist_name + ':' + track.track_uri}>
            <td>{track.artist_name}</td>
            <th scope="row"><a href={'https://open.spotify.com/track/' + track.track_uri.split(':').at(-1)} target="_blank" rel="noreferrer">{track.track_title || 'Spotify track'}</a></th>
            <td>{Number(track.qualified_listens).toLocaleString()}</td>
            <td>{formatDate(track.last_listen)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p>Artist labels come from the campaign artist set in Railway. Spotify’s official stream totals are reported separately.</p>
    </section>
  </>;
}
