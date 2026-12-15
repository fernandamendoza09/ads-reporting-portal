import {NextResponse} from 'next/server';
import db from '../../../../lib/db.mjs';
import {campaignPlaylistUri} from '../../../../lib/spotify-campaign.mjs';

export const runtime = 'nodejs';

async function spotifyEntityTitle(trackUri) {
  const cached = await db.query('SELECT track_title FROM qualified_listens WHERE track_uri=$1 AND track_title IS NOT NULL ORDER BY id DESC LIMIT 1', [trackUri]);
  if (cached.rows[0]?.track_title) return cached.rows[0].track_title;
  const [, kind, trackId] = trackUri.split(':');
  try {
    const spotifyUrl = `https://open.spotify.com/${kind}/${trackId}`;
    const response = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(spotifyUrl), {signal: AbortSignal.timeout(3500), headers: {'user-agent': 'Mozilla/5.0'}});
    if (response.ok) {
      const data = await response.json();
      if (typeof data.title === 'string' && data.title.trim()) return data.title.trim().slice(0, 300);
    }
  } catch {}
  return `Spotify ${kind} ${trackId}`;
}

export async function POST(request) {
  if (!process.env.DATABASE_URL) return NextResponse.json({error: 'Analytics storage is unavailable.'}, {status: 503});
  const origin = request.headers.get('origin');
  const hosts = new Set([request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host].flatMap((value) => value ? value.split(',').map((part) => part.trim().toLowerCase()) : []));
  try {
    if (!origin || !hosts.has(new URL(origin).host.toLowerCase())) return NextResponse.json({error: 'Invalid origin.'}, {status: 403});
  } catch {
    return NextResponse.json({error: 'Invalid origin.'}, {status: 403});
  }
  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({error: 'Invalid request.'}, {status: 400});
  }
  const body = payload && typeof payload === 'object' ? payload : {};
  const trackUri = typeof body.trackUri === 'string' ? body.trackUri : '';
  const eventKey = typeof body.eventKey === 'string' ? body.eventKey : '';
  const isTrack = /^spotify:track:[A-Za-z0-9]{10,32}$/.test(trackUri);
  const isCampaignPlaylist = Boolean(campaignPlaylistUri()) && trackUri === campaignPlaylistUri();
  if ((!isTrack && !isCampaignPlaylist) || !/^[A-Za-z0-9-]{16,64}$/.test(eventKey)) return NextResponse.json({error: 'Invalid listen event.'}, {status: 400});
  try {
    const trackTitle = await spotifyEntityTitle(trackUri);
    const artistName = (process.env.SPOTIFY_CAMPAIGN_ARTIST || 'Unassigned artist').trim().slice(0, 200);
    await db.query('INSERT INTO qualified_listens (event_key, track_uri, track_title, artist_name) VALUES ($1,$2,$3,$4) ON CONFLICT (event_key) DO NOTHING', [eventKey, trackUri, trackTitle, artistName]);
    return NextResponse.json({ok: true}, {status: 201});
  } catch {
    return NextResponse.json({error: 'Could not save listen event.'}, {status: 503});
  }
}
