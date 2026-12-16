'use client';

import {useEffect, useRef, useState} from 'react';
import {initializeMetaPixel, sendQualifiedListen} from './meta-pixel';
import styles from './listen.module.css';

const SPOTIFY_IFRAME_API = 'https://open.spotify.com/embed/iframe-api/v1';
const LISTEN_THRESHOLD_MS = 30_000;
const STARTUP_POSITION_CREDIT_CAP_MS = 3_000;

export default function SpotifyListenTracker({spotifyUrl, pixelId, showAdminCounter = false}) {
  const mountRef = useRef(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Start playback to begin.');
  const [ready, setReady] = useState(false);
  const [metaStatus, setMetaStatus] = useState('Initializing Meta');

  useEffect(() => initializeMetaPixel(pixelId, setMetaStatus), [pixelId]);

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
    let startupPositionCredited = false;
    let playbackStartedAt = 0;

    const fireQualifiedListen = (uri) => {
      if (eventSent) return;
      eventSent = true;
      setProgress(30);
      const eventKey = globalThis.crypto?.randomUUID?.() || Date.now().toString() + '-' + Math.random().toString(36).slice(2);
      // Fire at the 30-second mark so a slow database request cannot delay Meta tracking.
      const metaPixelSent = sendQualifiedListen(pixelId, uri, eventKey);
      if (showAdminCounter) setMessage('30 seconds reached. Saving listen and sending Meta Conversions API event…');
      fetch('/api/listen/qualified', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({trackUri: uri, eventKey}),
        keepalive: true,
        signal: AbortSignal.timeout(10_000),
      }).then((response) => {
        if (!response.ok) {
          return response.json().catch(() => null).then((body) => {
            throw new Error(body?.error || `HTTP ${response.status}`);
          });
        }
        return response.json().catch(() => ({}));
      }).then((result) => {
        if (showAdminCounter) {
          const capi = result?.metaCapi;
          if (capi?.ok) setMessage(metaPixelSent ? 'Listen saved. Meta Conversions API accepted the event; browser Pixel also fired.' : 'Listen saved. Meta Conversions API accepted the event.');
          else setMessage(`Listen saved internally, but Meta Conversions API failed: ${capi?.error || 'unknown error'}`);
        }
      }).catch((error) => {
        console.warn('Qualified listen could not be stored:', error);
        if (showAdminCounter) {
          const detail = error?.name === 'TimeoutError' ? 'the server did not respond within 10 seconds' : error?.message;
          setMessage(`30 seconds reached, but the listen or Meta event could not be confirmed: ${detail || 'Unknown error.'}`);
        }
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
      // Round the display up so the admin counter responds as soon as playback starts.
      // The qualified event still uses the exact 30,000 ms threshold below.
      const seconds = listenedMs >= LISTEN_THRESHOLD_MS ? 30 : Math.min(29, Math.ceil(listenedMs / 1000));
      setProgress(seconds);
      if (listenedMs >= LISTEN_THRESHOLD_MS) fireQualifiedListen(activeUri);
    };

    const resetTrack = (uri, now) => {
      activeUri = uri || '';
      listenedMs = 0;
      lastTickAt = now;
      isPlaying = false;
      eventSent = false;
      startupPositionCredited = false;
      playbackStartedAt = 0;
      setProgress(0);
      setMessage('Playback detected.');
    };

    const onPlaybackStarted = (event) => {
      const now = performance.now();
      accruePlayback(now);
      const uri = event?.data?.playingURI || '';
      // A repeated start of the same track is a new playback session.
      if (uri && (uri !== activeUri || eventSent)) resetTrack(uri, now);
      if (uri) {
        isPlaying = true;
        playbackStartedAt = now;
        setProgress(1);
      }
      lastTickAt = now;
      if (!eventSent) setMessage('Listening…');
    };

    const onPlaybackUpdate = (event) => {
      const data = event?.data;
      if (!data?.playingURI) return;
      const now = performance.now();
      accruePlayback(now);
      if (data.playingURI !== activeUri) resetTrack(data.playingURI, now);
      isPlaying = !data.isPaused && !data.isBuffering;
      // Reconcile a small iFrame event delay against Spotify's reported playhead.
      // Ignore larger gaps (likely a seek) and cap the startup adjustment at 3s.
      const positionMs = Number(data.position);
      if (isPlaying && !startupPositionCredited && Number.isFinite(positionMs) && positionMs > 0) {
        const elapsedSinceStart = playbackStartedAt ? now - playbackStartedAt : listenedMs;
        const missedStartupMs = positionMs - elapsedSinceStart;
        if (missedStartupMs > 0 && missedStartupMs <= STARTUP_POSITION_CREDIT_CAP_MS) {
          listenedMs += missedStartupMs;
        }
        startupPositionCredited = true;
        const seconds = listenedMs >= LISTEN_THRESHOLD_MS ? 30 : Math.min(29, Math.ceil(listenedMs / 1000));
        setProgress(seconds);
        if (listenedMs >= LISTEN_THRESHOLD_MS) fireQualifiedListen(activeUri);
      }
      lastTickAt = now;
      if (!eventSent) {
        setMessage(data.isBuffering ? 'Buffering…' : isPlaying ? 'Listening…' : 'Playback paused. Resume to continue.');
      }
    };

    const progressTimer = window.setInterval(() => accruePlayback(performance.now()), 250);
    const onApiReady = (iframeApi) => {
      if (disposed || !mountRef.current) return;
      iframeApi.createController(mountRef.current, {url: spotifyUrl, width: '100%', height: 352}, (embedController) => {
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
      {showAdminCounter && <p className={styles.setupHint}>Pixel {pixelId || 'unset'} · {metaStatus}</p>}
    </div>
  );
}
