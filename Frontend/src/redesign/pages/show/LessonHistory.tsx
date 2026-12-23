import { useState } from 'react';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { LessonRevision } from '../../api/types';
import { VERDICTS, revisionsOf } from '../../data/reflection';
import { invalidate } from '../../data/store';
import { formatWatchDate } from '../../data/rewatches';
import { useApi } from '../../data/useApi';
import { useDeletedToast } from '../../data/useUndo';
import { useToast } from '../../ui/Toast';

/** What you thought each time this lesson came back, newest first. The lesson above stays as you wrote it. */
export function LessonHistory({ series, type, id }: { series: number; type: LessonRevision['target_type']; id: number }) {
  const all = useApi<LessonRevision[]>(paths.lessons(series));
  const toast = useToast();
  const deleted = useDeletedToast();
  const [busy, setBusy] = useState(false);
  const revisions = revisionsOf(all.data, type, id);
  if (!revisions.length) return null;

  const remove = async (revision: LessonRevision) => {
    setBusy(true);
    try {
      const { undo } = await api.lessons.remove(revision.id);
      await invalidate('/lessons/');
      deleted({ text: 'Answer deleted', token: undo, back: 'Answer is back' });
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lesson-history">
      <h3>When it came back</h3>
      <ol>
        {revisions.map((revision) => {
          const date = formatWatchDate(revision.created_at);
          return (
            <li key={revision.id}>
              <p className="dim lesson-history-meta">
                {date} · {VERDICTS[revision.verdict]} ·{' '}
                <button type="button" className="link-btn" disabled={busy} onClick={() => void remove(revision)}>
                  Delete<span className="visually-hidden"> answer from {date}</span>
                </button>
              </p>
              {revision.text && <p className="lesson-history-text">{revision.text}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
