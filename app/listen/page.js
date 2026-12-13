import SpotifyListenTracker from './SpotifyListenTracker';
import styles from './listen.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Marissa Mur | Listen on Spotify',
  description: 'Listen to Marissa Mur on Spotify.',
};

const DEFAULT_SPOTIFY_URL = 'https://open.spotify.com/playlist/37i9dQZF1DZ06evO38n2oz';

export default function ListenPage() {
  const spotifyUrl = process.env.SPOTIFY_CAMPAIGN_URL || DEFAULT_SPOTIFY_URL;
  const pixelId = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID || '';

  return (
    <section className={styles.page}>
      <div className={styles.hero}>
        <p className={styles.eyebrow}>MARISSA MUR</p>
        <h1>Press play.<br />Stay for the music.</h1>
        <p className={styles.lede}>Listen to the playlist below.</p>
        <a className={styles.listenButton} href={spotifyUrl} target="_blank" rel="noreferrer">
          <span aria-hidden="true">▶</span> Open playlist in Spotify
        </a>
      </div>

      <SpotifyListenTracker spotifyUrl={spotifyUrl} pixelId={pixelId} />

      {pixelId && (
        <noscript>
          <img
            height="1"
            width="1"
            style={{display: 'none'}}
            src={`https://www.facebook.com/tr?id=${encodeURIComponent(pixelId)}&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>
      )}

      <p className={styles.note}>
        This page measures playback in the embedded player. Spotify determines its official stream counts independently.
      </p>
    </section>
  );
}
