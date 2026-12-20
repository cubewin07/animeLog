import type { CSSProperties } from "react";
import { formatTimestamp } from "../background/snapshot";
import type { RecorderStatus } from "../shared/types";

export interface PendingClipTrim {
  name: string;
  bytes: number;
  lookbackSec: number;
  recordedSec: number;
}

const megabytes = (bytes: number) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

/** While a clip records, the panel is only this: the video stays visible. */
export function RecordingStrip({ recorder, onStop }: { recorder: RecorderStatus; onStop: () => void }) {
  return (
    <div className="rec">
      <span className="rec-dot" aria-hidden="true" />
      <output>{formatTimestamp(recorder.clipSec)}</output>
      <span className="rec-size">{megabytes(recorder.clipBytes)}</span>
      <button type="button" className="solid" id="stop" onClick={onStop}>
        Stop <kbd>⌘⇧1</kbd>
      </button>
    </div>
  );
}

interface RecorderSetupProps {
  recorder: RecorderStatus;
  busy: boolean;
  onArm: () => void;
  onDisarm: () => void;
  onStart: () => void;
}

/** Before a clip: turn the recorder on, then start. */
export function RecorderSetup({ recorder, busy, onArm, onDisarm, onStart }: RecorderSetupProps) {
  const on = recorder.state === "armed";
  return (
    <div className="setup">
      <p>
        {on
          ? `The recorder is on. Your clip will include the last ${Math.floor(recorder.bufferSec)}s, and you can trim it after.`
          : "Turn on the recorder for this tab. It keeps the last couple of minutes ready, so a clip can start before you press."}
      </p>
      <div className="actions">
        {on && (
          <button type="button" className="quiet" onClick={onDisarm}>
            Turn off
          </button>
        )}
        <button type="button" className="solid" id="recorder-main" disabled={busy} onClick={on ? onStart : onArm}>
          {on ? "Start recording" : "Turn on recorder"} {!on && <kbd>A</kbd>}
        </button>
      </div>
    </div>
  );
}

interface TrimProps {
  clip: PendingClipTrim;
  start: number;
  end: number;
  onStart: (seconds: number) => void;
  onEnd: (seconds: number) => void;
}

/**
 * One timeline, split at the moment you pressed: the left handle moves through what came before,
 * the right one trims the tail. start is ≤ 0 (relative to the press); end is seconds cut off.
 */
export function TrimTimeline({ clip, start, end, onStart, onEnd }: TrimProps) {
  const before = Math.floor(clip.lookbackSec);
  const after = Math.max(1, Math.floor(clip.recordedSec - clip.lookbackSec));
  const kept = after - end - start;
  return (
    <div className="trim">
      <p>
        <b>{formatTimestamp(kept)}</b>
        <span>{start ? `Starts ${-start}s before you pressed` : "Starts where you pressed"}</span>
      </p>
      <div className="track">
        {before > 0 && (
          <input
            type="range"
            className="from"
            style={{ flexGrow: before, "--at": `${((before + start) / before) * 100}%` } as CSSProperties}
            min={-before}
            max={0}
            value={start}
            onChange={(e) => onStart(Number(e.target.value))}
            aria-label="Clip start"
            aria-valuetext={start ? `${-start} seconds before you pressed` : "Where you pressed"}
          />
        )}
        <input
          type="range"
          className="to"
          style={{ flexGrow: after, "--at": `${((after - end - 1) / Math.max(1, after - 1)) * 100}%` } as CSSProperties}
          min={1}
          max={after}
          value={after - end}
          onChange={(e) => onEnd(after - Number(e.target.value))}
          aria-label="Clip end"
          aria-valuetext={`${after - end} seconds after you pressed`}
        />
      </div>
    </div>
  );
}
