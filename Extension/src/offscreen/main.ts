import type { RuntimeMessage } from "../shared/messages";
import { deleteOpfsFile, muxClipToWebm } from "./mux";
import { TabClipRecorder } from "./recorder";
import { uploadClipChunked } from "./upload";

let recorder: TabClipRecorder | null = null;

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
  switch (msg?.type) {
    case "offscreen-arm": {
      void (async () => {
        try {
          if (recorder) await recorder.disarm();
          recorder = new TabClipRecorder({
            lookbackSec: msg.lookbackSec,
            clipMaxMb: msg.clipMaxMb,
            videoBitrate: msg.videoBitrate,
          });
          await recorder.arm(msg.streamId, msg.tabId);
          sendResponse({ ok: true, status: recorder.getStatus() });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "offscreen-disarm": {
      void (async () => {
        if (recorder) await recorder.disarm();
        recorder = null;
        sendResponse({ ok: true });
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
        status: recorder?.getStatus() ?? {
          state: "idle",
          tabId: null,
          bufferSec: 0,
          clipSec: 0,
          clipBytes: 0,
          maxBytes: 0,
          ceilingHit: false,
        },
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
          await deleteOpfsFile(clip.name);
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
