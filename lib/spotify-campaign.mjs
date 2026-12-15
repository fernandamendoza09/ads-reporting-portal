export const DEFAULT_SPOTIFY_URL = 'https://open.spotify.com/playlist/37i9dQZF1DZ06evO38n2oz';

export function campaignSpotifyUrl() {
  return process.env.SPOTIFY_CAMPAIGN_URL || DEFAULT_SPOTIFY_URL;
}

export function campaignPlaylistUri() {
  const value = campaignSpotifyUrl().trim();
  const uri = value.match(/^spotify:playlist:([A-Za-z0-9]{10,32})$/);
  if (uri) return 'spotify:playlist:' + uri[1];
  try {
    const url = new URL(value);
    if (url.hostname !== 'open.spotify.com') return '';
    const match = url.pathname.match(/^\/(?:intl-[a-zA-Z-]+\/)?playlist\/([A-Za-z0-9]{10,32})\/?$/);
    return match ? 'spotify:playlist:' + match[1] : '';
  } catch {
    return '';
  }
}
