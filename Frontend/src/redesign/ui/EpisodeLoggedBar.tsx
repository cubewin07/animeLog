import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { describeError } from '../api/http';
import type { LoggedSession, MomentKind } from '../api/types';
import {
  loggedHeading,
  nextScore,
  thoughtAmendPayload,
  unloggedMessage,
} from '../data/episodeLog';
import { amendSession, unlogSession } from '../data/sessions';
import { QuestionButton } from './QuestionButton';
import { useToast } from './Toast';
import './episodeLoggedBar.css';

export interface EpisodeLoggedBarProps {
  session: LoggedSession;
  onUndone: () => void;
  onAddMoment: (kind: MomentKind) => void;
  onDismiss: () => void;
}

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const MOMENT_BUTTONS: { kind: MomentKind; label: string; className: string }[] = [
  { kind: 'SCENE', label: '+ Scene', className: 'is-scene' },
  { kind: 'LINE', label: '+ Line', className: 'is-line' },
  { kind: 'CHARACTER', label: '+ Character', className: 'is-character' },
];

/**
 * Post-log inline bar for scoring, writing one thought, adding a moment, or undoing.
 * Does not steal focus when mounted; Escape while focus is inside dismisses it.
 */
export function EpisodeLoggedBar({ session, onUndone, onAddMoment, onDismiss }: EpisodeLoggedBarProps) {
  const inputId = useId();
  const scoreId = useId();
  const toast = useToast();
  const [syncedId, setSyncedId] = useState(session.id);
  const [score, setScore] = useState<number | null>(session.episode_score);
  const [thought, setThought] = useState(session.thought);
  const [savedThought, setSavedThought] = useState(session.thought);
  const [thoughtSaved, setThoughtSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);

  const scoreReqRef = useRef(0);
  const savingThoughtRef = useRef<string | null>(null);

  if (syncedId !== session.id) {
    setSyncedId(session.id);
    setScore(session.episode_score);
    setThought(session.thought);
    setSavedThought(session.thought);
    setThoughtSaved(false);
    setError(null);
    setUndoing(false);
    savingThoughtRef.current = null;
  }

  const pickScore = async (picked: number) => {
    const previous = score;
    const target = nextScore(score, picked);
    const reqId = scoreReqRef.current + 1;
    scoreReqRef.current = reqId;
    setScore(target);
    setError(null);
    try {
      await amendSession(session.id, { episode_score: target });
    } catch (err) {
      if (scoreReqRef.current === reqId) {
        setScore(previous);
        setError(describeError(err));
      }
    }
  };

  const saveThought = async () => {
    const payload = thoughtAmendPayload(thought, savedThought);
    if (!payload) return;
    if (savingThoughtRef.current === payload.thought) return;
    savingThoughtRef.current = payload.thought;
    setError(null);
    try {
      await amendSession(session.id, payload);
      setSavedThought(payload.thought);
      setThoughtSaved(true);
    } catch (err) {
      setError(describeError(err));
    } finally {
      if (savingThoughtRef.current === payload.thought) {
        savingThoughtRef.current = null;
      }
    }
  };

  const undo = async () => {
    setUndoing(true);
    setError(null);
    try {
      await unlogSession(session.id);
      toast(unloggedMessage(session));
      onUndone();
    } catch (err) {
      setError(describeError(err));
      setUndoing(false);
    }
  };

  const onBarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onDismiss();
    }
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveThought();
    }
  };

  const heading = loggedHeading(session);

  return (
    <div className="logged-bar" role="region" aria-label={heading} onKeyDown={onBarKeyDown}>
      <b className="logged-bar-title">{heading}</b>

      <div className="logged-bar-scores" role="group" aria-labelledby={scoreId}>
        <span id={scoreId} className="logged-bar-label">
          Score
        </span>
        {SCORES.map((n) => (
          <button
            key={n}
            type="button"
            className="logged-bar-score"
            aria-pressed={score === n}
            disabled={undoing}
            onClick={() => void pickScore(n)}
          >
            {n}
          </button>
        ))}
      </div>

      <label className="logged-bar-thought" htmlFor={inputId}>
        <span className="visually-hidden">One thought (optional)</span>
        <input
          id={inputId}
          type="text"
          placeholder="One thought (optional)"
          value={thought}
          disabled={undoing}
          onChange={(event) => {
            setThought(event.target.value);
            setThoughtSaved(false);
          }}
          onBlur={() => void saveThought()}
          onKeyDown={onInputKeyDown}
        />
        <span className="logged-bar-saved" role="status" aria-live="polite">
          {thoughtSaved ? 'Saved' : ''}
        </span>
      </label>
      <QuestionButton
        key={session.id}
        kind={session.episode_number ? 'episode' : 'lesson'}
        value={thought}
        series={session.series}
        episode={session.episode_number}
      />

      <div className="logged-bar-adds">
        {MOMENT_BUTTONS.map((btn) => (
          <button
            key={btn.kind}
            type="button"
            className={`logged-bar-add ${btn.className}`}
            disabled={undoing}
            onClick={() => onAddMoment(btn.kind)}
          >
            {btn.label}
          </button>
        ))}
      </div>

      <button type="button" className="logged-bar-undo" disabled={undoing} onClick={() => void undo()}>
        {undoing ? 'Undoing…' : 'Undo'}
      </button>

      <button
        type="button"
        className="logged-bar-dismiss"
        aria-label="Dismiss"
        disabled={undoing}
        onClick={onDismiss}
      >
        <span aria-hidden="true">×</span>
      </button>

      {error && (
        <p role="alert" className="field-error logged-bar-error">
          {error}
        </p>
      )}
    </div>
  );
}
