import type { DetectedShow, MomentKind, PanelDraft, ResolvedShow, VideoState } from "./types";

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
      captureId: string;
    }
  | {
      type: "panel-close";
      host: "overlay" | "window" | "tab";
      tabId: number | null;
      draft?: PanelDraft | null;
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
      attachFrame: boolean;
      timestampSeconds: number | null;
      resolved: ResolvedShow | null;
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
      detected: DetectedShow | null;
      series: number;
      seriesTitle: string;
      season: number | null;
      seasonTitle: string | null;
      movie: number | null;
      movieTitle: string | null;
      pendingItemId?: string;
    }
  | {
      type: "finish-session";
      sessionId: number;
      tabId: number | null;
      episodeScore: number | null;
      thought: string;
    }
  | {
      type: "resolve-conflict";
      action: "finish" | "discard" | "leave";
    }
  | {
      type: "retry-queue";
    }
  | {
      type: "list-pending";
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
      type: "offscreen-status";
    }
  | {
      type: "offscreen-mux-upload";
      startSec: number;
      endTrimSec: number;
      signature: {
        cloud_name: string;
        api_key: string;
        timestamp: number;
        folder: string;
        signature: string;
        upload_url: string;
      };
    };

export interface FrameCollectionResult {
  isTop: boolean;
  frameUrl: string;
  video: VideoState | null;
  detected: DetectedShow | null;
  fullscreen: boolean;
}
