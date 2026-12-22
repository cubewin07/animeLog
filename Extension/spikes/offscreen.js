// Spike 0.0: proves an offscreen document can be created and can reach getUserMedia and WebCodecs.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'offscreen-ping') return false;
  sendResponse({
    ok: true,
    getUserMedia: typeof navigator.mediaDevices?.getUserMedia === 'function',
    videoEncoder: typeof VideoEncoder === 'function',
    trackProcessor: typeof MediaStreamTrackProcessor === 'function',
  });
  return false;
});
