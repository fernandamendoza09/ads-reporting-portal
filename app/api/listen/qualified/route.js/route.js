import {NextResponse} from 'next/server';
import db from '../../../../lib/db.mjs';

export const runtime = 'nodejs';

async function spotifyTrackTitle(trackUri) {
  const cached = await db.query(
    'SELECT track_title FROM qualified_listens WHERE track_uri=$1 AND track_title IS NOT NULL ORDER BY id DESC LIMIT 1',
    [trackUri],
  );
  if (cached.rows[0]?.track_title) return cached.rows[0].track_title;

  const trackId = trackUri.split(':').at(-1);
  try {
    const spotifyUrl = 'https://open.spotify.com/track/' + trackId;
    const response = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(spotifyUrl), {
      signal: AbortSignal.timeout(3500),
      headers: {'user-agent': 'Mozilla/5.0'},
    });
    if (response.ok) {
      const data = await response.json();
      if (typeof data.title === 'string' && data.title.trim()) return data.title.trim().slice(0, 300);
    }
  } catch {}
  return 'Spotify track ' + trackId;
}

export async function POST(request) {
  if (!process.env.DATABASE_URL) return NextResponse.json({error: 'Analytics storage is unavailable.'}, {status: 503});

  const origin = request.headers.get('origin');
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').split(',')[0].trim();
  try {
    if (!origin || new URL(origin).host !== host) return NextResponse.json({error: 'Invalid origin.'}, {status: 403});
  } catch {
    return NextResponse.json({error: 'Invalid origin.'}, {status: 403});
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({error: 'Invalid request.'}, {status: 400});
  }
  const trackUri = typeof payload.trackUri === 'string' ? payload.trackUri : '';
  const eventKey = typeof payload.eventKey === 'string' ? payload.eventKey : '';
  if (!/^spotify:track:[A-Za-z0-9]{10,32}$/.test(trackUri) || !/^[A-Za-z0-9-]{16,64}$/.test(eventKey)) {
    return NextResponse.json({error: 'Invalid listen event.'}, {status: 400});
  }

  try {
    const trackTitle = await spotifyTrackTitle(trackUri);
    await db.query(
      'INSERT INTO qualified_listens (event_key, track_uri, track_title) VALUES ($1,$2,$3) ON CONFLICT (event_key) DO NOTHING',
      [eventKey, trackUri, trackTitle],
    );
    return NextResponse.json({ok: true}, {status: 201});
  } catch {
    return NextResponse.json({error: 'Could not save listen event.'}, {status: 503});
  }
}
