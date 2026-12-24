import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { Around, WorkDays } from '../../api/types';
import { spanText, watchDetail, workLine } from '../../data/context';
import { releaseOf, statusOf, type Release } from '../../data/library';
import { refreshAfterWrite } from '../../data/refresh';
import { useApi } from '../../data/useApi';
import { today } from '../../titles/titles';
import { SLOT, bg, sized } from '../../ui/images';
import { Async } from '../../ui/states';
import { useToast } from '../../ui/Toast';
import './aroundThen.css';

/** What you were working on, if Pulse recorded those days. Without it, nothing is missing. */
function Work({ start, end }: { start: string; end: string }) {
  const work = useApi<{ work: WorkDays | null }>(paths.workDays(start, end));
  const line = workLine(work.data?.work);
  return line ? <p className="dim around-work">{line}</p> : null;
}

/** The other things you watched in the days of a season, movie or rewatch. */
export function AroundWatches({ type, id }: { type: 'season' | 'movie' | 'rewatch'; id: number }) {
  const around = useApi<Around>(paths.around(type, id));
  return (
    <Async resource={around}>
      {({ from, to, ongoing, watches, more }) =>
        from && to ? (
          <div className="around">
            <p className="dim around-span">{spanText({ from, to, ongoing })}</p>
            {watches.length > 0 ? (
              <ul className="around-list" aria-label="Also watched around then">
                {watches.map((watch) => {
                  const detail = watchDetail(watch);
                  return (
                    <li key={watch.key}>
                      <Link to={`/show/${watch.series.id}`}>
                        <span
                          className="im"
                          style={watch.series.cover_url ? bg(sized(watch.series.cover_url, SLOT.small)) : undefined}
                          aria-hidden="true"
                        />
                        <span className="around-words">
                          <strong>{watch.series.title}</strong>
                          {detail && <span className="dim">{detail}</span>}
                          <span className="dim">{spanText(watch)}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="dim">Nothing else you watched has dates near these.</p>
            )}
            {more > 0 && <p className="dim">And {more} more.</p>}
            <Work start={from} end={ongoing ? today() : to} />
          </div>
        ) : (
          <p className="dim">Add when you watched it, and what else you were watching then shows up here.</p>
        )
      }
    </Async>
  );
}

/** Who you were with, where, what was going on. */
function ContextNote({ release }: { release: Release }) {
  const id = useId();
  const toast = useToast();
  const item = releaseOf(release);
  const saved = item.context?.trim() ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setFailure(null);
    try {
      await api.releases.update(release.type, item.id, { context: draft?.trim() || null });
      await refreshAfterWrite('/series/');
      toast('Saved');
      setDraft(null);
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  if (draft === null)
    return (
      <div>
        {saved && <p className="around-context">{saved}</p>}
        <button type="button" className="btn btn-quiet release-note-toggle" onClick={() => setDraft(saved)}>
          {saved ? 'Edit what was going on' : 'Add what was going on'}
        </button>
      </div>
    );
  return (
    <form
      className="release-note-edit"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="label" htmlFor={id}>
        Your life at the time
      </label>
      <textarea
        id={id}
        className="field release-note-input"
        rows={3}
        value={draft}
        placeholder="Who you watched with, where, what was going on…"
        disabled={saving}
        onChange={(event) => setDraft(event.target.value)}
      />
      {failure && (
        <p className="field-error" role="alert">
          {failure}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => setDraft(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** A watch in its time: your own words, what else you watched, what you worked on. */
export function AroundThen({ release }: { release: Release }) {
  const item = releaseOf(release);
  // Nothing has happened yet for a show you only plan to watch
  if (statusOf(release) === 'PLAN_TO_WATCH' && !item.context?.trim()) return null;
  return (
    <section className="around-then">
      <h2>Around this time</h2>
      <ContextNote release={release} />
      <AroundWatches type={release.type} id={item.id} />
    </section>
  );
}
