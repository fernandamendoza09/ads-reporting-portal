'use client';

import {useEffect, useRef, useState} from 'react';
import styles from './listen.module.css';

const SPOTIFY_IFRAME_API = 'https://open.spotify.com/embed/iframe-api/v1';
const LISTEN_THRESHOLD_MS = 30_000;

export default function SpotifyListenTracker({spotifyUrl, pixelId, showAdminCounter = false}) {
  const mountRef = useRef(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Start playback to begin.');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!mountRef.current || !spotifyUrl) return undefined;
    let disposed = false;
    let controller;
    let apiScript;
    let activeUri = '';
    let listenedMs = 0;
    let lastTickAt = 0;
    let isPlaying = false;
    let eventSent = false;

    const fireQualifiedListen = (uri) => {
      if (eventSent) return;
      eventSent = true;
      setProgress(30);
      if (showAdminCounter) setMessage('30 seconds reached. Saving listen…');
      const eventKey = globalThis.crypto?.randomUUID?.() || Date.now().toString() + '-' + Math.random().toString(36).slice(2);
      fetch('/api/listen/qualified', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({trackUri: uri, eventKey}),
        keepalive: true,
      }).then((response) => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        if (showAdminCounter) setMessage('Qualified listen saved.');
        // The database is the source of record; Meta only mirrors saved events.
        if (pixelId && typeof window.fbq === 'function') {
          window.fbq('trackCustom', 'QualifiedListen30s', {track_uri: uri, listen_threshold_seconds: 30});
        }
      }).catch((error) => {
        console.warn('Qualified listen could not be stored:', error);
        if (showAdminCounter) setMessage('30 seconds reached, but the listen could not be saved.');
      });
    };

    const accruePlayback = (now) => {
      if (!activeUri || !isPlaying || eventSent) {
        lastTickAt = now;
        return;
      }
      const elapsed = Math.max(0, now - lastTickAt);
      lastTickAt = now;
      // Ignore long gaps from a suspended tab; count ordinary timer throttling.
      if (elapsed > 0 && elapsed <= 10_000) listenedMs += elapsed;
      const seconds = Math.min(30, Math.floor(listenedMs / 1000));
      setProgress(seconds);
      if (listenedMs >= LISTEN_THRESHOLD_MS) fireQualifiedListen(activeUri);
    };

    const resetTrack = (uri, now) => {
      activeUri = uri || '';
      listenedMs = 0;
      lastTickAt = now;
      isPlaying = false;
      eventSent = false;
      setProgress(0);
      setMessage('Playback detected.');
    };

    const onPlaybackStarted = (event) => {
      const now = performance.now();
      accruePlayback(now);
      const uri = event?.data?.playingURI || '';
      // A repeated start of the same track is a new playback session.
      if (uri && (uri !== activeUri || eventSent)) resetTrack(uri, now);
      if (uri) isPlaying = true;
      lastTickAt = now;
      setMessage('Listening…');
    };

    const onPlaybackUpdate = (event) => {
      const data = event?.data;
      if (!data?.playingURI) return;
      const now = performance.now();
      accruePlayback(now);
      if (data.playingURI !== activeUri) resetTrack(data.playingURI, now);
      isPlaying = !data.isPaused && !data.isBuffering;
      lastTickAt = now;
      if (!eventSent) {
  setMessage(data.isBuffering ? 'Buffering…' : isPlaying ? 'Listening…' : 'Playback paused. Resume to continue.');
}
    };

    const progressTimer = window.setInterval(() => accruePlayback(performance.now()), 250);
    const onApiReady = (iframeApi) => {
      if (disposed || !mountRef.current) return;
      iframeApi.createController(mountRef.current, {url: spotifyUrl, width: 640, height: 352}, (embedController) => {
        if (disposed) {
          embedController.destroy();
          return;
        }
        controller = embedController;
        setReady(true);
        controller.addListener('playback_started', onPlaybackStarted);
        controller.addListener('playback_update', onPlaybackUpdate);
      });
    };

    window.onSpotifyIframeApiReady = onApiReady;
    apiScript = document.createElement('script');
    apiScript.src = SPOTIFY_IFRAME_API;
    apiScript.async = true;
    document.body.appendChild(apiScript);
    return () => {
      disposed = true;
      window.clearInterval(progressTimer);
      if (controller) controller.destroy();
      if (apiScript?.parentNode) apiScript.parentNode.removeChild(apiScript);
      if (window.onSpotifyIframeApiReady === onApiReady) delete window.onSpotifyIframeApiReady;
    };
  }, [spotifyUrl, pixelId, showAdminCounter]);

  return (
    <div className={styles.playerCard}>
      <div className={styles.playerHead}>
        <div>
          <span className={styles.playerLabel}>SPOTIFY PLAYER</span>
          <p>{ready ? message : 'Loading the playlist…'}</p>
        </div>
        {showAdminCounter && <div className={styles.counter} aria-live="polite">
          <strong>{String(progress).padStart(2, '0')}<span>/30</span></strong>
          <small>seconds</small>
        </div>}
      </div>
      {showAdminCounter && <div className={styles.progressTrack} role="progressbar" aria-label="Qualified listen progress" aria-valuemin={0} aria-valuemax={30} aria-valuenow={progress}>
        <div className={styles.progressFill} style={{width: (progress / 30) * 100 + '%'}} />
      </div>}
      <div ref={mountRef} className={styles.spotifyEmbed} />
      {!pixelId && <p className={styles.setupHint}>Add META_PIXEL_ID in Railway Variables to send the event to Meta.</p>}
    </div>
  );
}
