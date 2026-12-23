import { useState } from 'react';
import { paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { QuestionKind } from '../api/types';
import { useApi } from '../data/useApi';
import './questionButton.css';

/**
 * "Give me a question" for an empty reflection box; press again for another one.
 * The question stays while you answer it. The questions come from the backend, which shares them
 * with the animelog-journal skill.
 */
export function QuestionButton({
  kind,
  value,
  series,
  episode,
  character,
}: {
  kind: QuestionKind;
  /** What's in the box now. */
  value: string;
  series?: number;
  episode?: number | null;
  character?: string;
}) {
  const [turn, setTurn] = useState(-1);
  const asked = turn >= 0;
  const found = useApi<{ questions: string[] }>(
    asked ? paths.questions({ for: kind, series, episode: episode ?? undefined, character: character?.trim() || undefined }) : null
  );
  const empty = !value.trim();
  const list = found.data?.questions ?? [];
  const question = asked && list.length ? list[turn % list.length] : null;
  if (!empty && !question) return null;

  return (
    <div className="question">
      <p className="question-text" aria-live="polite">
        {question}
      </p>
      {asked && found.error !== undefined && !question && (
        <p className="field-error" role="alert">
          {describeError(found.error)}
        </p>
      )}
      {empty && (
        <button
          type="button"
          className="link-btn question-ask"
          disabled={asked && found.pending}
          onClick={() => {
            if (found.error !== undefined) void found.reload();
            setTurn(turn + 1);
          }}
        >
          {question ? 'Another question' : 'Give me a question'}
        </button>
      )}
    </div>
  );
}
