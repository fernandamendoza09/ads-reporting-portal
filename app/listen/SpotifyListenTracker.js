'use client';

import {useEffect, useRef, useState} from 'react';
import styles from './listen.module.css';

const SPOTIFY_IFRAME_API = 'https://open.spotify.com/embed/iframe-api/v1';
const LISTEN_THRESHOLD_MS = 30_000;

export default function SpotifyListenTracker({spotifyUrl, pixelId}) {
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
    let lastPosition = 0;
    let lastUpdateAt = 0;
    let wasPlaying = false;
    let eventSent = false;

    const setupPixel = () => {
      if (!pixelId || typeof window === 'undefined') return;

      if (!window.fbq) {
        const fbq = function (...args) {
          if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
          else fbq.queue.push(args);
        };
        if (!window._fbq) window._fbq = fbq;
        fbq.push = fbq;
        fbq.loaded = true;
        fbq.version = '2.0';
        fbq.queue = [];
        window.fbq = fbq;

        const script = document.createElement('script');
        script.async = true;
        script.src = 'https://connect.facebook.net/en_US/fbevents.js';
        document.head.appendChild(script);
      }

      window.__listenPixelIds = window.__listenPixelIds || [];
      if (!window.__listenPixelIds.includes(pixelId)) {
        window.fbq('init', pixelId);
        window.fbq('track', 'PageView');
        window.__listenPixelIds.push(pixelId);
      }
    };

    const fireQualifiedListen = (uri) => {
      if (eventSent) return;
      eventSent = true;
      setProgress(30);
      setMessage('30-second listen recorded.');
      if (pixelId && typeof window.fbq === 'function') {
        window.fbq('trackCustom', 'QualifiedListen30s', {
          track_uri: uri,
          listen_threshold_seconds: 30,
        });
      }
    };

    const resetTrack = (uri, position, now) => {
      activeUri = uri || '';
      listenedMs = 0;
      lastPosition = Number(position) || 0;
      lastUpdateAt = now;
      wasPlaying = false;
      eventSent = false;
      setProgress(0);
      setMessage('Playback detected.');
    };

    const onPlaybackStarted = (event) => {
      const uri = event?.data?.playingURI || '';
      if (uri && uri !== activeUri) {
        resetTrack(uri, 0, performance.now());
        wasPlaying = true;
      }
      setMessage('Listening…');
    };

    const onPlaybackUpdate = (event) => {
      const data = event?.data;
      if (!data?.playingURI) return;

      const now = performance.now();
      const position = Number(data.position) || 0;
      const isBuffering = Boolean(data.isBuffering);
      const isPlaying = !data.isPaused && !isBuffering;

      if (data.playingURI !== activeUri) resetTrack(data.playingURI, position, now);

      const elapsed = Math.max(0, now - lastUpdateAt);
      const positionDelta = position - lastPosition;

      // Count only forward playback consistent with elapsed wall time. This ignores seeks.
      if (wasPlaying && !isBuffering && positionDelta > 0 && positionDelta <= elapsed + 500) {
        listenedMs += positionDelta;
      }

      lastPosition = position;
      lastUpdateAt = now;
      wasPlaying = isPlaying;

      const seconds = Math.min(30, Math.floor(listenedMs / 1000));
      setProgress(seconds);
      setMessage(isPlaying ? 'Listening…' : 'Playback paused. Resume to continue.');

      if (listenedMs >= LISTEN_THRESHOLD_MS) fireQualifiedListen(data.playingURI);
    };

    const onApiReady = (iframeApi) => {
      if (disposed || !mountRef.current) return;
      iframeApi.createController(
        mountRef.current,
        {url: spotifyUrl, width: 640, height: 352},
        (embedController) => {
          if (disposed) {
            embedController.destroy();
            return;
          }
          controller = embedController;
          setReady(true);
          controller.addListener('playback_started', onPlaybackStarted);
          controller.addListener('playback_update', onPlaybackUpdate);
        },
      );
    };

    setupPixel();
    window.onSpotifyIframeApiReady = onApiReady;
    apiScript = document.createElement('script');
    apiScript.src = SPOTIFY_IFRAME_API;
    apiScript.async = true;
    document.body.appendChild(apiScript);

    return () => {
      disposed = true;
      if (controller) controller.destroy();
      if (apiScript?.parentNode) apiScript.parentNode.removeChild(apiScript);
      if (window.onSpotifyIframeApiReady === onApiReady) delete window.onSpotifyIframeApiReady;
    };
  }, [spotifyUrl, pixelId]);

  return (
    <div className={styles.playerCard}>
      <div className={styles.playerHead}>
        <div>
          <span className={styles.playerLabel}>SPOTIFY PLAYER</span>
          <p>{ready ? message : 'Loading the playlist…'}</p>
        </div>
        <div className={styles.counter} aria-live="polite">
          <strong>{String(progress).padStart(2, '0')}<span>/30</span></strong>
          <small>seconds</small>
        </div>
      </div>
      <div className={styles.progressTrack} role="progressbar" aria-label="Qualified listen progress" aria-valuemin={0} aria-valuemax={30} aria-valuenow={progress}>
        <div className={styles.progressFill} style={{width: (progress / 30) * 100 + '%'}} />
      </div>
      <div ref={mountRef} className={styles.spotifyEmbed} />
      {!pixelId && <p className={styles.setupHint}>Add META_PIXEL_ID in Railway Variables to send the event to Meta.</p>}
    </div>
  );
}
