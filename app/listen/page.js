import {identity} from '../../lib/auth';
import {campaignSpotifyUrl} from '../../lib/spotify-campaign.mjs';
import SpotifyListenTracker from './SpotifyListenTracker';
import styles from './listen.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Marissa Mur | Listen on Spotify',
  description: 'Listen to Marissa Mur on Spotify.',
};

export default async function ListenPage() {
  const spotifyUrl = campaignSpotifyUrl();
  const pixelId = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID || '2630612587350428';
  const showAdminCounter = Boolean((await identity())?.admin);
  return (
    <section className={`${styles.page} listenPage`}>
      <SpotifyListenTracker spotifyUrl={spotifyUrl} pixelId={pixelId} showAdminCounter={showAdminCounter} />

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
