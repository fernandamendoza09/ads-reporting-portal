import Script from 'next/script';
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
  const pixelCode = pixelId ? `
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;
s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', ${JSON.stringify(pixelId)});
fbq('track', 'PageView');
` : '';

  return (
    <section className={styles.page}>
      {pixelCode && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {pixelCode}
        </Script>
      )}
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
