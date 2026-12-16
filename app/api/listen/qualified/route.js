import {NextResponse} from 'next/server';
import db from '../../../../lib/db.mjs';
import {campaignPlaylistUri} from '../../../../lib/spotify-campaign.mjs';

export const runtime = 'nodejs';

async function sendMetaCapiEvent({pixelId, accessToken, apiVersion, eventKey, trackUri, origin, request}) {
  if (!pixelId) return {ok: false, error: 'Meta Pixel ID is not configured.'};
  if (!accessToken) return {ok: false, error: 'Meta Conversions API access token is not configured.'};
  if (!apiVersion) return {ok: false, error: 'Meta Graph API version is not configured.'};

  const forwardedFor = request.headers.get('x-forwarded-for');
  const clientIp = (forwardedFor?.split(',')[0] || request.headers.get('x-real-ip') || '').trim();
  const userAgent = request.headers.get('user-agent') || '';
  const eventUrl = new URL('/listen', origin).toString();
  const userData = {};
  if (clientIp) userData.client_ip_address = clientIp;
  if (userAgent) userData.client_user_agent = userAgent;

  try {
    const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({data: [{
        event_name: 'QualifiedListen30s',
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventKey,
        action_source: 'website',
        event_source_url: eventUrl,
        user_data: userData,
        custom_data: trackUri.startsWith('spotify:playlist:')
          ? {playlist_uri: trackUri, listen_threshold_seconds: 30}
          : {track_uri: trackUri, listen_threshold_seconds: 30},
      }]}),
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) {
      const code = result?.error?.code;
      const message = typeof result?.error?.message === 'string' ? result.error.message.slice(0, 240) : `Meta returned HTTP ${response.status}.`;
      return {ok: false, error: code ? `Meta error ${code}: ${message}` : message};
    }
    if (typeof result.events_received === 'number' && result.events_received < 1) {
      return {ok: false, error: 'Meta received the request but accepted no events.'};
    }
    return {ok: true};
  } catch (error) {
    return {ok: false, error: error?.name === 'TimeoutError' ? 'Meta did not respond within 8 seconds.' : 'Could not reach Meta Conversions API.'};
  }
}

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
    const meta = await sendMetaCapiEvent({
      pixelId: process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID || '2630612587350428',
      accessToken: process.env.META_CAPI_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN,
      apiVersion: process.env.META_CAPI_API_VERSION || process.env.META_API_VERSION || 'v25.0',
      eventKey,
      trackUri,
      origin,
      request,
    });
    return NextResponse.json({ok: true, metaCapi: meta}, {status: 201});
  } catch {
    return NextResponse.json({error: 'Could not save listen event.'}, {status: 503});
  }
}
