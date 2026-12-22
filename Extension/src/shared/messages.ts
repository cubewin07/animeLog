import type { DetectedShow, MomentKind, PanelDraft, ResolvedShow, SignedClipUpload, VideoState } from "./types";

export type VideoEventName = "play" | "pause" | "ended";

export type RuntimeMessage =
  | {
      type: "video-event";
      event: VideoEventName;
      video: VideoState;
      frameUrl: string;
    }
  | {
      type: "collect-frame";
    }
  | {
      type: "test-connection";
      apiBaseUrl?: string;
      token?: string;
    }
  | {
      type: "settings-updated";
    }
  | {
      type: "get-status";
    }
  | {
      type: "get-capture";
      captureId?: string;
    }
  | {
      type: "save-draft";
      tabId: number;
      draft: PanelDraft;
    }
  | {
      type: "panel-save-moment";
      captureId: string;
      host: "overlay" | "window" | "tab";
      tabId: number | null;
      kind: MomentKind;
      text: string;
      why: string;
      characterNames: string[];
      timestampSeconds: number | null;
      attachFrame: boolean;
      resolved: ResolvedShow | null;
    }
  | {
      type: "panel-close";
      host: "overlay" | "window" | "tab";
      tabId: number | null;
      draft?: PanelDraft | null;
    }
  | {
      type: "search-shows";
      query: string;
    }
  | {
      type: "get-series-detail";
      seriesId: number;
    }
  | {
      type: "link-show";
      captureId?: string;
      pendingItemId?: string;
      detected: DetectedShow | null;
      series: number;
      seriesTitle: string;
      season: number | null;
      seasonTitle: string | null;
      movie: number | null;
      movieTitle: string | null;
    }
  | {
      type: "resolve-conflict";
      action: "finish" | "discard" | "leave";
      sessionId: number;
    }
  | {
      type: "finish-episode";
      sessionId: number;
      tabId: number | null;
      episodeScore: number | null;
      thought: string;
    }
  | {
      type: "dismiss-finish-prompt";
    }
  | {
      type: "list-pending";
    }
  | {
      type: "retry-queue";
    }
  | {
      type: "recorder-status";
    }
  | {
      type: "recorder-arm";
      tabId: number;
    }
  | {
      type: "recorder-disarm";
    }
  | {
      type: "recorder-start-clip";
    }
  | {
      type: "recorder-stop-clip";
    }
  | {
      type: "recorder-discard-clip";
    }
  | {
      /** From the offscreen page: the recorder stopped by itself, e.g. because its tab was closed. */
      type: "recorder-ended";
    }
  | {
      type: "recorder-save-clip";
      captureId: string;
      host: "overlay" | "window" | "tab";
      tabId: number | null;
      startSec: number;
      endTrimSec: number;
      text: string;
      why: string;
      timestampSeconds: number | null;
      resolved: ResolvedShow | null;
    }
  | {
      type: "offscreen-arm";
      streamId: string;
      tabId: number;
      lookbackSec: number;
      clipMaxMb: number;
      videoBitrate: number;
    }
  | {
      type: "offscreen-disarm";
    }
  | {
      type: "offscreen-start-clip";
    }
  | {
      type: "offscreen-stop-clip";
    }
  | {
      type: "offscreen-discard-clip";
    }
  | {
      type: "offscreen-status";
    }
  | {
      type: "offscreen-mux-upload";
      startSec: number;
      endTrimSec: number;
      signature: SignedClipUpload;
    };

export interface FrameCollectionResult {
  isTop: boolean;
  frameUrl: string;
  video: VideoState | null;
  detected: DetectedShow | null;
  fullscreen: boolean;
}
