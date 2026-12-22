import type { DetectedShow, VideoState } from "./types";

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
    };

export interface FrameCollectionResult {
  isTop: boolean;
  frameUrl: string;
  video: VideoState | null;
  detected: DetectedShow | null;
  fullscreen: boolean;
}
