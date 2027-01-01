import type { FrameCollectionResult, VideoEventName } from "../shared/messages";
import type { VideoState } from "../shared/types";
import { detectPage } from "../sites";

declare global {
  interface Window {
    __animelogDetectorInstalled?: boolean;
  }
}

function collectVideos(root: Document | ShadowRoot, out: HTMLVideoElement[] = []): HTMLVideoElement[] {
  root.querySelectorAll("video").forEach((v) => out.push(v));
  root.querySelectorAll("*").forEach((el) => {
    if (el.shadowRoot) collectVideos(el.shadowRoot, out);
  });
  return out;
}

function toVideoState(video: HTMLVideoElement): VideoState {
  return {
    currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
    duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null,
    paused: video.paused,
    width: video.clientWidth || video.videoWidth || 0,
    height: video.clientHeight || video.videoHeight || 0,
  };
}

function pickBestVideo(doc: Document): HTMLVideoElement | null {
  const videos = collectVideos(doc).filter((v) => v.readyState > 0 || v.currentTime > 0);
  if (!videos.length) return null;
  videos.sort(
    (a, b) => Number(!b.paused) - Number(!a.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
  );
  return videos[0] ?? null;
}

if (!window.__animelogDetectorInstalled) {
  window.__animelogDetectorInstalled = true;

  const emitVideoEvent = (event: VideoEventName, video: HTMLVideoElement) => {
    try {
      chrome.runtime.sendMessage({
        type: "video-event",
        event,
        video: toVideoState(video),
        frameUrl: location.href,
      });
    } catch {
      // Extension reloaded or context invalidated.
    }
  };

  for (const eventName of ["play", "pause", "ended"] as const) {
    document.addEventListener(
      eventName,
      (e) => {
        if (e.target instanceof HTMLVideoElement) {
          emitVideoEvent(eventName, e.target);
        }
      },
      true,
    );
  }

  // Already playing when this was added: its play event is long gone.
  const alreadyPlaying = pickBestVideo(document);
  if (alreadyPlaying && !alreadyPlaying.paused) emitVideoEvent("play", alreadyPlaying);

  // Leaving the page stops the video without a pause event.
  window.addEventListener("pagehide", () => {
    const playing = pickBestVideo(document);
    if (playing && !playing.paused) emitVideoEvent("pause", playing);
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== "collect-frame") return false;
    const isTop = window === window.top;
    const best = pickBestVideo(document);
    const result: FrameCollectionResult = {
      isTop,
      frameUrl: location.href,
      video: best ? toVideoState(best) : null,
      detected: isTop ? detectPage(document, location.href) : null,
      fullscreen: Boolean(document.fullscreenElement),
    };
    sendResponse(result);
    return false;
  });
}
