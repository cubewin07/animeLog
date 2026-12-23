import { useId, useState } from 'react';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import { releaseOf, type Release } from '../data/library';
import { refreshAfterWrite } from '../data/refresh';
import { formatWatchDate } from '../data/rewatches';
import { QuestionButton } from './QuestionButton';
import { useToast } from './Toast';
import './letter.css';

/** A few words to yourself as you start; it comes back when you finish. */
export function LetterPrompt({ release, onDone }: { release: Release; onDone: () => void }) {
  const id = useId();
  const toast = useToast();
  const item = releaseOf(release);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const save = async () => {
    if (!text.trim()) {
      setFailure('Write something first, or skip it.');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await api.releases.update(release.type, item.id, { expectation: text.trim() });
      await refreshAfterWrite('/series/');
      toast('Letter kept until you finish');
      onDone();
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  return (
    <form
      className="letter-prompt"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="letter-title" htmlFor={id}>
        Why {release.series.title}, and why now?
      </label>
      <p className="dim letter-hint">A letter to yourself. You'll read it again when you finish.</p>
      <textarea
        id={id}
        className="field"
        rows={3}
        value={text}
        disabled={saving}
        onChange={(event) => setText(event.target.value)}
      />
      <QuestionButton kind="letter" value={text} series={release.series.id} />
      {failure && (
        <p className="field-error" role="alert">
          {failure}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Keep the letter'}
        </button>
        <button type="button" className="btn btn-quiet" disabled={saving} onClick={onDone}>
          Skip
        </button>
      </div>
    </form>
  );
}

/** The letter, opened at the end. */
export function LetterFromStart({ release }: { release: Release }) {
  const item = releaseOf(release);
  if (!item.expectation?.trim()) return null;
  const started = formatWatchDate(item.start_date);
  return (
    <figure className="letter">
      <figcaption className="dim">What you wrote when you started{started ? `, ${started}` : ''}</figcaption>
      <blockquote className="quote">{item.expectation}</blockquote>
    </figure>
  );
}
