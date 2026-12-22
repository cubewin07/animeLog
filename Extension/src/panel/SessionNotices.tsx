import { useState } from "react";
import type { FinishPromptState, SessionConflict } from "../shared/types";

/** Sends a session message; returns what went wrong, if anything. */
async function send(message: Record<string, unknown>): Promise<string | null> {
  try {
    const res = (await chrome.runtime.sendMessage(message)) as { ok: boolean; error?: string };
    return res?.ok ? null : res?.error || "AnimeLog didn’t answer. Try again.";
  } catch {
    return "AnimeLog didn’t answer. Try again.";
  }
}

export function ConflictNotice({ conflict, onDone }: { conflict: SessionConflict; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const { id, series_title, episode_number } = conflict.openSession;
  const act = async (action: "finish" | "discard" | "leave") => {
    const failed = await send({ type: "resolve-conflict", action, sessionId: id });
    if (failed) setError(failed);
    else onDone();
  };
  return (
    <section className="banner">
      <p>
        <b>
          {series_title}
          {episode_number ? `, episode ${episode_number},` : ""}
        </b>{" "}
        is still open in AnimeLog.
      </p>
      <div className="banner-actions">
        <button type="button" className="mini-btn accent" onClick={() => void act("finish")}>
          Finish it
        </button>
        <button type="button" className="mini-btn" onClick={() => void act("discard")}>
          Discard it
        </button>
        <button type="button" className="mini-btn" onClick={() => void act("leave")}>
          Leave it
        </button>
      </div>
      {error && <p className="is-missing">{error}</p>}
    </section>
  );
}

export function FinishEpisode({ prompt, onDone }: { prompt: FinishPromptState; onDone: () => void }) {
  const [score, setScore] = useState("");
  const [thought, setThought] = useState("");
  const [error, setError] = useState<string | null>(null);
  const finish = async () => {
    const failed = await send({
      type: "finish-episode",
      sessionId: prompt.sessionId,
      tabId: prompt.tabId,
      episodeScore: score ? Number(score) : null,
      thought,
    });
    if (failed) setError(failed);
    else onDone();
  };
  const dismiss = async () => {
    await send({ type: "dismiss-finish-prompt" });
    onDone();
  };
  return (
    <form
      className="banner"
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
    >
      <p>
        <b>{prompt.episodeNumber ? `Finish episode ${prompt.episodeNumber}?` : `Finish ${prompt.seriesTitle}?`}</b>
      </p>
      <div className="finish-row">
        <input
          className="which-input"
          type="number"
          min={1}
          max={10}
          value={score}
          onChange={(e) => setScore(e.target.value)}
          placeholder="1–10"
          aria-label="Episode score, 1 to 10"
        />
        <input
          className="which-input"
          value={thought}
          onChange={(e) => setThought(e.target.value)}
          placeholder="One thought about it"
          aria-label="One thought about the episode"
        />
        <button type="submit" className="mini-btn accent">
          Finish
        </button>
      </div>
      <div className="banner-actions">
        <button type="button" className="mini-btn" onClick={() => void dismiss()}>
          Dismiss
        </button>
      </div>
      {error && <p className="is-missing">{error}</p>}
    </form>
  );
}
