// Reports play / pause / ended of <video> elements in this frame to the service worker.
// Registered for all sites and all frames once all-sites access is granted.
if (!window.__animelogSpikeDetector) {
  window.__animelogSpikeDetector = true;
  const send = (event, video) => {
    try {
      chrome.runtime.sendMessage({ type: 'video-event', event, currentTime: video.currentTime, frameUrl: location.href });
    } catch {
      // Extension reloaded: this old content script can no longer talk to it.
    }
  };
  for (const name of ['play', 'pause', 'ended']) {
    document.addEventListener(
      name,
      (e) => {
        if (e.target instanceof HTMLVideoElement) send(name, e.target);
      },
      true,
    );
  }
}
