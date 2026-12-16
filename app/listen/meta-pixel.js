const SDK_URL = 'https://connect.facebook.net/en_US/fbevents.js';

export function initializeMetaPixel(pixelId, onStatus) {
  if (!pixelId) {
    onStatus('No pixel configured');
    return () => {};
  }

  if (typeof window.fbq !== 'function') {
    const fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    fbq.queue = [];
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
  }

  window.__listenPixelIds ||= new Set();
  if (!window.__listenPixelIds.has(pixelId)) {
    window.fbq('init', pixelId);
    window.__listenPixelIds.add(pixelId);
  }
  window.fbq('track', 'PageView');

  if (typeof window.fbq.callMethod === 'function') {
    onStatus('Meta script loaded');
    return () => {};
  }

  let script = Array.from(document.scripts).find((item) => item.src === SDK_URL);
  const needsScript = !script;
  if (!script) {
    script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
  }
  const loaded = () => onStatus('Meta script loaded');
  const blocked = () => onStatus('Meta script failed to load');
  script.addEventListener('load', loaded);
  script.addEventListener('error', blocked);
  onStatus('Waiting for Meta script');
  if (needsScript) document.head.appendChild(script);
  return () => {
    script.removeEventListener('load', loaded);
    script.removeEventListener('error', blocked);
  };
}

export function sendQualifiedListen(pixelId, uri, eventId) {
  if (!pixelId || typeof window.fbq !== 'function' || typeof window.fbq.callMethod !== 'function') return false;
  const entity = uri.startsWith('spotify:playlist:') ? {playlist_uri: uri} : {track_uri: uri};
  window.fbq('trackCustom', 'QualifiedListen30s', {...entity, listen_threshold_seconds: 30}, {eventID: eventId});
  return true;
}
