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
    };

export interface FrameCollectionResult {
  isTop: boolean;
  frameUrl: string;
  video: VideoState | null;
  detected: DetectedShow | null;
  fullscreen: boolean;
}
