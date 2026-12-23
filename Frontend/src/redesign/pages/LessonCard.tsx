import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Lesson, LessonVerdict } from '../api/types';
import { lessonSource } from '../data/reflection';
import { invalidate } from '../data/store';
import { formatRelativeAge } from '../data/watching';
import { useToast } from '../ui/Toast';

const SAVED: Record<LessonVerdict, string> = {
  STILL_TRUE: 'Still true, noted',
  DIFFERENT: 'Noted. What you first wrote stays too',
  REVISED: 'Reworded. What you first wrote stays too',
};

/** One old lesson a day, and what you think of it now. */
export function LessonCard({ lesson, today }: { lesson: Lesson; today: Date }) {
  const id = useId();
  const toast = useToast();
  const [answer, setAnswer] = useState<'DIFFERENT' | 'REVISED' | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const show = `/show/${lesson.series.id}?release=${lesson.release.type}-${lesson.release.id}`;

  const save = async (verdict: LessonVerdict, words = '') => {
    if (verdict === 'REVISED' && !words.trim()) {
      setFailure('Write it the way you see it now.');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await api.lessons.answer({
        target_type: lesson.target_type,
        target_id: lesson.target_id,
        verdict,
        text: words.trim(),
      });
      toast(SAVED[verdict]);
      await invalidate('/lessons/');
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  const open = (next: 'DIFFERENT' | 'REVISED') => {
    setAnswer(next);
    setText(next === 'REVISED' ? lesson.text : '');
    setFailure(null);
  };

  return (
    <section className="watching-resurface">
      <h2>
        From your journal <Link to={show}>Read more</Link>
      </h2>
      <div className="lesson-card">
        <blockquote className="quote lesson-card-text">{lesson.text}</blockquote>
        <p className="resurface-meta">
          <span>{lessonSource(lesson)}</span>
          <span>{formatRelativeAge(lesson.date, today)}</span>
        </p>
        {answer ? (
          <form
            className="lesson-card-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save(answer, text);
            }}
          >
            <label className="label" htmlFor={id}>
              {answer === 'REVISED' ? 'How would you put it now?' : 'What changed? (optional)'}
            </label>
            <textarea
              id={id}
              className="field"
              rows={3}
              autoFocus
              value={text}
              disabled={saving}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => setAnswer(null)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="actions" role="group" aria-label="Is this still true for you?">
            <button type="button" className="btn" disabled={saving} onClick={() => void save('STILL_TRUE')}>
              Still true
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => open('DIFFERENT')}>
              I see it differently now
            </button>
            <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => open('REVISED')}>
              Reword it
            </button>
          </div>
        )}
        {failure && (
          <p className="field-error" role="alert">
            {failure}
          </p>
        )}
      </div>
    </section>
  );
}
