import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { formatTimestamp, withoutSeries } from "../background/snapshot";
import type {
  CaptureSnapshot,
  FinishPromptState,
  MomentKind,
  PanelDraft,
  PendingClipTrim,
  RecorderStatus,
  ResolvedShow,
  SessionConflict,
} from "../shared/types";
import { RecorderSetup, RecordingStrip, TrimTimeline } from "./ClipStep";
import { ConflictNotice, FinishEpisode } from "./SessionNotices";
import { useFitWindow } from "./useFitWindow";
import { WhichShow } from "./WhichShow";

type Kind = "scene" | "line" | "character";
type PanelMode = Kind | "clip";
type Host = "overlay" | "window" | "tab";

const KINDS: Kind[] = ["scene", "line", "character"];
const MODES: PanelMode[] = [...KINDS, "clip"];
const WORD: Record<PanelMode, string> = { scene: "Scene", line: "Line", character: "Character", clip: "Clip" };
const MOMENT_KIND: Record<Kind, MomentKind> = { scene: "SCENE", line: "LINE", character: "CHARACTER" };
/** Where typing starts for each kind. */
const MAIN_FIELD: Record<PanelMode, string> = { scene: "text", line: "line", character: "name", clip: "text" };
/** The kind buttons sit between the picture and the fields; Tab goes past them. */
const TAB_ON: Record<string, string> = { line: "who", name: "text" };
const TAB_BACK: Record<string, string> = { who: "line", line: "kind", name: "kind" };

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

const focusOn = (id: string) => document.getElementById(id)?.focus();

function lastKind(): Kind {
  const saved = localStorage.getItem("animelog:lastMode") as Kind | null;
  return saved && KINDS.includes(saved) ? saved : "line";
}

function looksBlack(img: HTMLImageElement): boolean {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 18;
  const ctx = c.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, 32, 18);
  const d = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  }
  return sum / (d.length / 4) < 8;
}

export function PanelApp() {
  const params = new URLSearchParams(location.search);
  const host = (params.get("host") as Host) || "tab";
  const tabId = Number(params.get("tab")) || null;
  const captureId = params.get("capture") || "";

  const [loaded, setLoaded] = useState(false);
  const [capture, setCapture] = useState<CaptureSnapshot | null>(null);
  const [resolved, setResolved] = useState<ResolvedShow | null>(null);
  const [linking, setLinking] = useState<"asked" | "opened" | null>(null);
  const [conflict, setConflict] = useState<SessionConflict | null>(null);
  const [finishPrompt, setFinishPrompt] = useState<FinishPromptState | null>(null);

  const [mode, setMode] = useState<PanelMode | null>(null); // null: still picking
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const [why, setWhy] = useState("");
  const [keepPicture, setKeepPicture] = useState(true);
  const [pictureBlack, setPictureBlack] = useState(false);
  const [offsetSec, setOffsetSec] = useState(0);
  const [status, setStatus] = useState<{ text: string; missing?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [recorder, setRecorder] = useState<RecorderStatus>(IDLE);
  const [recorderBusy, setRecorderBusy] = useState(false);
  const [clip, setClip] = useState<PendingClipTrim | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const panelRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const growFrom = useRef<DOMRect | null>(null);
  useFitWindow(panelRef, host === "window");

  function showTrim(next: PendingClipTrim) {
    setClip(next);
    setTrimStart(0);
    setTrimEnd(0);
  }

  useEffect(() => {
    void chrome.runtime
      .sendMessage({ type: "get-capture", captureId })
      .then(
        (res: {
          capture?: CaptureSnapshot | null;
          draft?: PanelDraft | null;
          sessionConflict?: SessionConflict | null;
          finishPrompt?: FinishPromptState | null;
          recorder?: RecorderStatus;
        }) => {
          if (res?.capture) {
            setCapture(res.capture);
            setResolved(res.capture.resolved);
            if (!res.capture.resolved) setLinking("asked");
          }
          if (res?.draft) {
            setMode(res.draft.mode);
            setText(res.draft.text);
            setWho(res.draft.who);
            setWhy(res.draft.why);
            setKeepPicture(res.draft.attachFrame);
            setOffsetSec(res.draft.timestampOffsetSec);
          }
          setConflict(res?.sessionConflict ?? null);
          setFinishPrompt(res?.finishPrompt ?? null);
          if (res?.recorder) {
            setRecorder(res.recorder);
            if (res.recorder.clip) setClip(res.recorder.clip);
            if (res.recorder.clip || res.recorder.state === "clipping") setMode("clip");
          }
        },
      )
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [captureId]);

  useEffect(() => {
    if (!capture?.frameDataUrl) return;
    const img = new Image();
    img.onload = () => setPictureBlack(looksBlack(img));
    img.src = capture.frameDataUrl;
  }, [capture?.frameDataUrl]);

  // Follow the recorder. Hotkey or size ceiling can stop a clip while the panel is open.
  useEffect(() => {
    if (recorder.state === "idle") return;
    const timer = window.setInterval(() => {
      void chrome.runtime
        .sendMessage({ type: "recorder-status" })
        .then(async (res: { status?: RecorderStatus }) => {
          if (!res?.status) return;
          if (recorder.state === "clipping" && res.status.state !== "clipping") {
            if (res.status.clip) showTrim(res.status.clip);
            else await stopClip();
          }
          setRecorder(res.status);
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [recorder.state]);

  // Keep the draft as you type, so closing with the hotkey never loses anything.
  useEffect(() => {
    const activeTab = capture?.tabId ?? tabId;
    if (!loaded || saved || saving || activeTab == null || mode === "clip") return;
    const timer = window.setTimeout(() => {
      const draft: PanelDraft = {
        mode,
        text,
        who,
        why,
        attachFrame: keepPicture,
        timestampOffsetSec: offsetSec,
        updatedAt: new Date().toISOString(),
      };
      void chrome.runtime.sendMessage({ type: "save-draft", tabId: activeTab, draft }).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [loaded, saved, saving, capture?.tabId, tabId, mode, text, who, why, keepPicture, offsetSec]);

  const recording = recorder.state === "clipping";
  useLayoutEffect(() => {
    if (!loaded) return;
    if (!mode) {
      focusOn(`pick-${lastKind()}`);
      return;
    }
    if (recording) {
      focusOn("stop");
      return;
    }
    if (mode === "clip" && !clip) {
      focusOn("recorder-main");
      return;
    }
    const el = frameRef.current;
    const from = growFrom.current;
    growFrom.current = null;
    if (el && from && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const to = el.getBoundingClientRect();
      if (to.width) {
        const s = from.width / to.width;
        el.animate(
          [
            {
              transformOrigin: "0 0",
              transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${s})`,
            },
            { transformOrigin: "0 0", transform: "none" },
          ],
          { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
      }
    }
    focusOn(MAIN_FIELD[mode]);
  }, [loaded, mode, clip, recording, recorder.state]);

  const pictureUrl = capture?.frameDataUrl && !pictureBlack ? capture.frameDataUrl : null;
  const withPicture = Boolean(pictureUrl && keepPicture);
  const pictureNote = !capture
    ? null
    : !capture.video
      ? "No video found on this tab. Text only."
      : pictureBlack
        ? "This frame looks black (the site may block screenshots)."
        : !capture.frameDataUrl
          ? "The browser didn’t allow a picture of this tab."
          : null;

  const time =
    capture?.video?.currentTime != null
      ? Math.min(capture.video.duration ?? Infinity, Math.max(0, Math.floor(capture.video.currentTime) + offsetSec))
      : null;

  function choose(next: PanelMode) {
    if (recording || saved) return;
    if (!mode) growFrom.current = document.querySelector(`#pick-${next} .card`)?.getBoundingClientRect() ?? null;
    if (next !== "clip") localStorage.setItem("animelog:lastMode", next);
    setLinking(null);
    setStatus(null);
    if (next === mode) focusOn(MAIN_FIELD[next]);
    setMode(next);
  }

  async function close() {
    const activeTab = capture?.tabId ?? tabId;
    const draft: PanelDraft | null =
      !saved && activeTab != null && mode !== "clip"
        ? {
            mode,
            text,
            who,
            why,
            attachFrame: keepPicture,
            timestampOffsetSec: offsetSec,
            updatedAt: new Date().toISOString(),
          }
        : null;
    await chrome.runtime.sendMessage({ type: "panel-close", host, tabId: activeTab, draft }).catch(() => {});
    if (host === "tab") window.close();
  }

  async function recorderCall(message: Record<string, unknown>, failure: string) {
    setRecorderBusy(true);
    setStatus(null);
    try {
      const res = (await chrome.runtime.sendMessage(message)) as {
        ok: boolean;
        status?: RecorderStatus;
        clip?: PendingClipTrim;
        error?: string;
      };
      if (!res?.ok) setStatus({ text: res?.error || failure, missing: true });
      if (res?.ok && res.status) setRecorder(res.status);
      return res;
    } catch {
      setStatus({ text: failure, missing: true });
      return null;
    } finally {
      setRecorderBusy(false);
    }
  }

  const turnOnRecorder = () => {
    const targetTab = capture?.tabId ?? tabId;
    if (targetTab == null) return Promise.resolve(null);
    return recorderCall({ type: "recorder-arm", tabId: targetTab }, "The recorder couldn’t start on this tab.");
  };
  const startClip = () => recorderCall({ type: "recorder-start-clip" }, "Recording couldn’t start.");
  const stopClip = async () => {
    const res = await recorderCall({ type: "recorder-stop-clip" }, "The recording couldn’t be stopped.");
    if (res?.ok && res.clip) showTrim(res.clip);
  };
  const discardClip = async () => {
    const res = await recorderCall({ type: "recorder-discard-clip" }, "The clip couldn’t be discarded.");
    if (!res?.ok) return;
    setClip(null);
    setText("");
    setWhy("");
  };
  const turnOffRecorder = async () => {
    if ((await recorderCall({ type: "recorder-disarm" }, "The recorder couldn’t be turned off."))?.ok) {
      setRecorder(IDLE);
    }
  };

  async function save() {
    if (saving || saved || !mode) return;
    if (mode === "clip") {
      if (!clip) return;
    } else if (mode === "character" && !who.trim()) {
      focusOn("name");
      return setStatus({ text: "Add a name first", missing: true });
    } else if (!text.trim()) {
      focusOn(mode === "line" ? "line" : "text");
      const what = { scene: "Say what happens first", line: "Type the line first", character: "Say what they did first" };
      return setStatus({ text: what[mode], missing: true });
    }

    setSaving(true);
    setStatus(mode === "clip" ? { text: "Uploading the clip…" } : null);
    const common = {
      captureId: capture?.captureId || captureId || crypto.randomUUID(),
      host,
      tabId: capture?.tabId ?? tabId,
      text,
      why,
      timestampSeconds: time,
      resolved,
    };
    let res: { ok: boolean; queuedNeedsShow?: boolean; error?: string } | null = null;
    try {
      res = await chrome.runtime.sendMessage(
        mode === "clip"
          ? { type: "recorder-save-clip", ...common, startSec: trimStart, endTrimSec: trimEnd }
          : {
              type: "panel-save-moment",
              ...common,
              kind: MOMENT_KIND[mode],
              characterNames:
                mode === "scene"
                  ? []
                  : who
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
              attachFrame: withPicture,
            },
      );
    } catch (err) {
      res = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    setSaving(false);
    if (!res?.ok) return setStatus({ text: res?.error || "That didn’t save. Try again.", missing: true });
    setSaved(true);
    setStatus({ text: res.queuedNeedsShow ? "Saved. Link the show later from the toolbar." : "Saved" });
    if (host === "tab") window.close();
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.matches('textarea, select, input:not([type="checkbox"], [type="range"])');
      const go = (action: () => void) => {
        e.preventDefault();
        action();
      };
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") return go(() => void save());
      if (e.key === "Escape" && host !== "overlay") return go(() => void close());
      if (e.key === "Tab") {
        const to = (e.shiftKey ? TAB_BACK : TAB_ON)[target.id];
        if (to) go(() => focusOn(to === "kind" && mode ? `kind-${mode}` : to));
        return;
      }
      if (e.key === "Enter" && !e.isComposing && (target.id === "name" || target.id === "who")) {
        return go(() => focusOn(target.id === "name" ? "text" : "why"));
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      const digit = MODES[Number(e.key) - 1];
      if (digit) return go(() => choose(digit));
      if (e.key === "Enter" && target.dataset.choose) return go(() => choose(target.dataset.choose as PanelMode));
      if (e.key.toLowerCase() === "a" && mode === "clip" && recorder.state === "idle") {
        return go(() => void turnOnRecorder());
      }
      if (e.key.toLowerCase() === "p" && mode && mode !== "clip" && pictureUrl) {
        return go(() => setKeepPicture((v) => !v));
      }

      const group = target.closest("[data-arrows]");
      if (group && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const buttons = [...group.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        const i = buttons.indexOf(target as HTMLButtonElement);
        go(() => buttons[(i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length]?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /** The same episode can be asked about twice: it ended, and it's in the way of the next one. */
  function sessionDone(sessionId: number) {
    if (conflict?.openSession.id === sessionId) setConflict(null);
    if (finishPrompt?.sessionId === sessionId) setFinishPrompt(null);
  }

  if (recording) {
    return (
      <main ref={panelRef} className="panel" data-kind="clip">
        <RecordingStrip recorder={recorder} onStop={() => void stopClip()} />
      </main>
    );
  }

  const title = resolved?.seriesTitle || capture?.detected?.title || "New moment";
  const release = resolved?.seasonTitle || resolved?.movieTitle;
  const meta = [
    withoutSeries(release, title),
    capture?.detected?.episode ? `Episode ${capture.detected.episode}` : null,
    !mode && time != null ? formatTimestamp(time) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const panelClass = ["panel", mode && mode !== "clip" && !withPicture && "no-picture", saved && "saved"]
    .filter(Boolean)
    .join(" ");
  const shotStyle = pictureUrl ? ({ "--shot": `url("${pictureUrl}")` } as CSSProperties) : undefined;

  return (
    <main ref={panelRef} className={panelClass} data-kind={mode ?? undefined} style={shotStyle}>
      <header>
        <div>
          <h1>{title}</h1>
          <p>
            {meta}
            {meta && capture ? " · " : ""}
            {capture && (
              <button type="button" className="text-btn" onClick={() => setLinking((v) => (v ? null : "opened"))}>
                {resolved ? "Change" : "Link show"}
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          className="close"
          onClick={() => void close()}
          aria-label="Close"
          title="Close (or press the hotkey again). What you typed is kept."
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </header>

      {(linking === "opened" || (linking && !mode)) && (
        <WhichShow
          captureId={capture?.captureId}
          detected={capture?.detected ?? null}
          autoFocus={linking === "opened"}
          onLinked={(next) => {
            setResolved(next);
            setLinking(null);
            focusOn(mode ? MAIN_FIELD[mode] : `pick-${lastKind()}`);
          }}
          onCancel={() => setLinking(null)}
        />
      )}
      {!mode && conflict && <ConflictNotice conflict={conflict} onDone={() => sessionDone(conflict.openSession.id)} />}
      {!mode && finishPrompt && <FinishEpisode prompt={finishPrompt} onDone={() => sessionDone(finishPrompt.sessionId)} />}

      {!mode && (
        <>
          <div className="cards" data-arrows role="group" aria-label="What do you want to keep?">
            {KINDS.map((k, i) => (
              <button key={k} type="button" id={`pick-${k}`} data-kind={k} data-choose={k} onClick={() => choose(k)}>
                <span className="card shot">
                  {k !== "scene" && <i />}
                  {k === "line" && <i />}
                </span>
                <span className="word">
                  {WORD[k]} <kbd>{i + 1}</kbd>
                </span>
              </button>
            ))}
          </div>
          {pictureNote && <p className="note">{pictureNote}</p>}
          <button type="button" className="clip-row" data-choose="clip" onClick={() => choose("clip")}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" />
              <circle cx="8" cy="8" r="2" fill="currentColor" />
            </svg>
            Record a clip <kbd>4</kbd>
            {recorder.state === "armed" && <span>Last {Math.floor(recorder.bufferSec)}s ready</span>}
          </button>
        </>
      )}

      {mode && (
        <>
          {mode !== "clip" && (
            <div ref={frameRef} className="frame shot">
              {mode === "line" && (
                <div className="on-frame for-line">
                  <textarea
                    id="line"
                    rows={1}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    aria-label="The line"
                    placeholder="Type the line"
                  />
                </div>
              )}
              {mode === "character" && (
                <div className="on-frame for-character">
                  <i />
                  <input
                    id="name"
                    value={who}
                    onChange={(e) => setWho(e.target.value)}
                    aria-label="Character’s name"
                    placeholder="Who is it?"
                    autoComplete="off"
                  />
                </div>
              )}
            </div>
          )}

          <div className="bar">
            <div className="kinds" data-arrows role="group" aria-label="Kind">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  id={`kind-${m}`}
                  data-choose={m}
                  aria-pressed={mode === m}
                  onClick={() => choose(m)}
                >
                  {WORD[m]}
                </button>
              ))}
            </div>
            {time != null && (
              <div className="time" role="group" aria-label="Time in the episode">
                <button type="button" aria-label="5 seconds earlier" onClick={() => setOffsetSec((s) => s - 5)}>
                  −5s
                </button>
                <output>{formatTimestamp(time)}</output>
                <button type="button" aria-label="5 seconds later" onClick={() => setOffsetSec((s) => s + 5)}>
                  +5s
                </button>
              </div>
            )}
          </div>

          {mode === "clip" && !clip && (
            <>
              <RecorderSetup
                recorder={recorder}
                busy={recorderBusy}
                onArm={() => void turnOnRecorder()}
                onDisarm={() => void turnOffRecorder()}
                onStart={() => void startClip()}
              />
              {status && (
                <footer>
                  <p id="status" role="status" className={status.missing ? "is-missing" : ""}>
                    {status.text}
                  </p>
                </footer>
              )}
            </>
          )}

          {(mode !== "clip" || clip) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {mode === "clip" && clip && (
                <TrimTimeline clip={clip} start={trimStart} end={trimEnd} onStart={setTrimStart} onEnd={setTrimEnd} />
              )}
              {mode === "line" && (
                <label className="field">
                  <span>Who said it</span>
                  <input id="who" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Optional" autoComplete="off" />
                </label>
              )}
              {mode !== "line" && (
                <label className="field">
                  <span>{mode === "character" ? "What they did" : "What happens"}</span>
                  <textarea
                    id="text"
                    rows={1}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={mode === "clip" ? "Optional" : undefined}
                  />
                </label>
              )}
              <label className="field">
                <span>Why it matters</span>
                <textarea id="why" rows={1} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Optional" />
              </label>

              <footer>
                {mode !== "clip" && pictureUrl && !saved && (
                  <label className="keep">
                    <input type="checkbox" checked={keepPicture} onChange={(e) => setKeepPicture(e.target.checked)} /> Keep the
                    picture
                  </label>
                )}
                <p id="status" role="status" className={status?.missing ? "is-missing" : ""}>
                  {status?.text}
                </p>
                {mode === "clip" && !saved && (
                  <button type="button" className="quiet" disabled={saving || recorderBusy} onClick={() => void discardClip()}>
                    Discard
                  </button>
                )}
                {!saved && (
                  <button type="submit" className="solid" id="save" disabled={saving}>
                    {saving ? "Saving…" : `Save ${mode}`} <kbd>⌘↵</kbd>
                  </button>
                )}
              </footer>
            </form>
          )}
        </>
      )}
    </main>
  );
}
