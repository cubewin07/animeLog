import type { RuntimeMessage } from "../shared/messages";
import type { RecorderStatus } from "../shared/types";
import { deleteOldClips } from "./files";
import { muxClipToWebm } from "./mux";
import { TabClipRecorder } from "./recorder";
import { uploadClipChunked } from "./upload";

let recorder: TabClipRecorder | null = null;

const IDLE: RecorderStatus = {
  state: "idle",
  tabId: null,
  bufferSec: 0,
  clipSec: 0,
  clipBytes: 0,
  maxBytes: 0,
  ceilingHit: false,
  clip: null,
};

/** Turn the recorder off and forget its clip. */
async function dropRecorder(): Promise<void> {
  const old = recorder;
  recorder = null;
  await old?.disarm();
  await old?.discardClip();
}

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
  switch (msg?.type) {
    case "offscreen-arm": {
      void (async () => {
        try {
          await dropRecorder();
          await deleteOldClips().catch(() => {});
          recorder = new TabClipRecorder({
            lookbackSec: msg.lookbackSec,
            clipMaxMb: msg.clipMaxMb,
            videoBitrate: msg.videoBitrate,
            onEnded: () => void chrome.runtime.sendMessage({ type: "recorder-ended" }).catch(() => {}),
          });
          await recorder.arm(msg.streamId, msg.tabId);
          sendResponse({ ok: true, status: recorder.getStatus() });
        } catch (err) {
          await dropRecorder().catch(() => {});
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "offscreen-disarm": {
      void (async () => {
        await dropRecorder().catch(() => {});
        sendResponse({ ok: true });
      })();
      return true;
    }

    case "offscreen-discard-clip": {
      void (async () => {
        await recorder?.discardClip().catch(() => {});
        sendResponse({ ok: true, status: recorder?.getStatus() ?? IDLE });
      })();
      return true;
    }

    case "offscreen-start-clip": {
      void (async () => {
        try {
          if (!recorder) throw new Error("Recorder is not armed.");
          const info = await recorder.startClip();
          sendResponse({ ok: true, ...info, status: recorder.getStatus() });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "offscreen-stop-clip": {
      void (async () => {
        try {
          if (!recorder) throw new Error("Recorder is not armed.");
          const clip = await recorder.stopClip();
          sendResponse({
            ok: true,
            clip: {
              name: clip.name,
              bytes: clip.bytes,
              lookbackSec: clip.lookbackSec,
              recordedSec: clip.recordedSec,
            },
            status: recorder.getStatus(),
          });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "offscreen-status": {
      sendResponse({
        ok: true,
        status: recorder?.getStatus() ?? IDLE,
      });
      return false;
    }

    case "offscreen-mux-upload": {
      void (async () => {
        try {
          const clip = recorder?.getLastClip();
          if (!clip) throw new Error("No recorded clip to mux.");
          const muxed = await muxClipToWebm(clip, {
            startSec: msg.startSec,
            endTrimSec: msg.endTrimSec,
          });
          const uploaded = await uploadClipChunked(muxed.blob, msg.signature);
          await recorder?.discardClip();
          sendResponse({
            ok: true,
            public_id: uploaded.public_id,
            bytes: uploaded.bytes || muxed.bytes,
            duration: uploaded.duration || muxed.durationSec,
          });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    default:
      return false;
  }
});
