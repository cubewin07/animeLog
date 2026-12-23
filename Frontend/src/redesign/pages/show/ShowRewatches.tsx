import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { Rewatch, Series } from '../../api/types';
import { releaseOf, releasesOf, type Release } from '../../data/library';
import { formatWatchDate, originalForRewatch, rewatchTargetPayload, rewatchedRelease } from '../../data/rewatches';
import { releaseKey } from '../../data/showReleases';
import { refreshAfterWrite } from '../../data/refresh';
import { useApi } from '../../data/useApi';
import { useDeletedToast } from '../../data/useUndo';
import { today } from '../../titles/titles';
import { DateField } from '../../ui/DateField';
import { QuestionButton } from '../../ui/QuestionButton';
import { Select } from '../../ui/Select';
import { Async } from '../../ui/states';
import { useToast } from '../../ui/Toast';
import { AroundWatches } from './AroundThen';
import { ThenAndNowButton } from './ThenAndNow';

interface RewatchDraft {
  targetKey: string;
  startDate: string;
  finishDate: string;
  rating: string;
  notes: string;
  context: string;
}

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function refreshRewatches() {
  return refreshAfterWrite('/rewatches/', '/series/');
}

function RewatchForm({
  series,
  releases,
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  series: Series;
  releases?: Release[];
  initial: RewatchDraft;
  submitLabel: string;
  onSave: (draft: RewatchDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (err) {
      setError(describeError(err));
      setSaving(false);
    }
  };

  return (
    <div className="rewatch-form">
      {releases && releases.length > 1 && (
        <div className="title-field">
          <label className="label" htmlFor="rewatch-release">
            Which season or movie
          </label>
          <Select
            id="rewatch-release"
            value={draft.targetKey}
            disabled={saving}
            searchable={releases.length >= 8}
            onChange={(next) => setDraft({ ...draft, targetKey: next })}
            options={releases.map((r) => ({
              value: releaseKey(r),
              label: releaseOf(r).title,
              description: r.type === 'movie' ? 'Movie' : `${r.season.total_episodes ?? '?'} episodes`,
            }))}
          />
        </div>
      )}

      <div className="rewatch-dates">
        <div className="title-field">
          <label className="label" htmlFor="rewatch-start">
            Started
          </label>
          <DateField
            id="rewatch-start"
            value={draft.startDate}
            disabled={saving}
            onChange={(next) => setDraft({ ...draft, startDate: next })}
          />
        </div>
        <div className="title-field">
          <label className="label" htmlFor="rewatch-finish">
            Finished
          </label>
          <DateField
            id="rewatch-finish"
            value={draft.finishDate}
            disabled={saving}
            onChange={(next) => setDraft({ ...draft, finishDate: next })}
          />
        </div>
      </div>

      <fieldset className="status-fieldset">
        <legend className="label">Score this time (optional)</legend>
        <div className="score-grid" role="group" aria-label={`Score for ${series.title} rewatch`}>
          {SCORES.map((n) => (
            <button
              key={n}
              type="button"
              className="score-choice num"
              disabled={saving}
              aria-pressed={draft.rating === String(n)}
              onClick={() => setDraft({ ...draft, rating: draft.rating === String(n) ? '' : String(n) })}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="title-field">
        <label className="label" htmlFor="rewatch-notes">
          What you noticed this time
        </label>
        <textarea
          id="rewatch-notes"
          className="field release-note-input"
          rows={3}
          value={draft.notes}
          disabled={saving}
          placeholder="What felt different on a second watch…"
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
        />
        <QuestionButton kind="rewatch" value={draft.notes} series={series.id} />
      </div>

      <div className="title-field">
        <label className="label" htmlFor="rewatch-context">
          Your life at the time
        </label>
        <textarea
          id="rewatch-context"
          className="field release-note-input"
          rows={2}
          value={draft.context}
          disabled={saving}
          placeholder="Who you watched with, where, what was going on…"
          onChange={(event) => setDraft({ ...draft, context: event.target.value })}
        />
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void submit()}>
          {saving ? 'Saving…' : submitLabel}
        </button>
        <button type="button" className="btn btn-quiet" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function RewatchCard({ rewatch, series }: { rewatch: Rewatch; series: Series }) {
  const toast = useToast();
  const deleted = useDeletedToast();
  const [editing, setEditing] = useState(false);
  const [showsAround, setShowsAround] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const thenWatch = originalForRewatch(rewatch, series);
  const thenDate = formatWatchDate(thenWatch.date);
  const nowDate = formatWatchDate(rewatch.finish_date ?? rewatch.start_date);
  const target = rewatchedRelease(rewatch);

  const saveEdit = async (draft: RewatchDraft) => {
    await api.rewatches.update(rewatch.id, {
      start_date: draft.startDate || null,
      finish_date: draft.finishDate || null,
      rating: draft.rating ? Number(draft.rating) : null,
      notes: draft.notes.trim() || null,
      context: draft.context.trim() || null,
    });
    await refreshRewatches();
    toast('Rewatch saved');
    setEditing(false);
  };

  const remove = async () => {
    setDeleting(true);
    try {
      const { undo } = await api.rewatches.remove(rewatch.id);
      await refreshRewatches();
      deleted({ text: 'Rewatch deleted', token: undo, back: 'Rewatch is back' });
    } catch (err) {
      toast(describeError(err));
      setDeleting(false);
    }
  };

  return (
    <article className="rewatch-card">
      <header className="rewatch-card-head">
        <span className="dim">{thenWatch.title} · watched again</span>
        <div className="actions">
          {!editing && target && <ThenAndNowButton target={target} what={thenWatch.title} />}
          {!editing && !rewatch.episode_number && (
            <button
              type="button"
              className="btn btn-quiet"
              aria-expanded={showsAround}
              onClick={() => setShowsAround(!showsAround)}
            >
              Around this time<span className="visually-hidden">: {thenWatch.title}</span>
            </button>
          )}
          {!editing && (
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>
              Edit rewatch
            </button>
          )}
          {!editing &&
            (confirmDelete ? (
              <span className="editor-confirm">
                <span className="dim">Delete this rewatch?</span>
                <button type="button" className="btn editor-delete" disabled={deleting} onClick={() => void remove()}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-quiet editor-delete-ask"
                onClick={() => setConfirmDelete(true)}
              >
                Delete rewatch
              </button>
            ))}
        </div>
      </header>

      {editing ? (
        <RewatchForm
          series={series}
          initial={{
            targetKey: `${rewatch.target_type}-${rewatch.target_id}`,
            startDate: rewatch.start_date ?? '',
            finishDate: rewatch.finish_date ?? '',
            rating: rewatch.rating != null ? String(rewatch.rating) : '',
            notes: rewatch.notes ?? '',
            context: rewatch.context ?? '',
          }}
          submitLabel="Save rewatch"
          onSave={saveEdit}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="then-now">
          <div className="then-now-col">
            <span className="dim then-now-label">Then{thenDate ? ` · ${thenDate}` : ''}</span>
            <span className="then-now-score num">{thenWatch.rating ?? '—'}</span>
            <p className={thenWatch.notes?.trim() ? 'then-now-note' : 'then-now-note dim'}>
              {thenWatch.notes?.trim() || 'No original note saved.'}
            </p>
          </div>
          <div className="then-now-col is-now">
            <span className="dim then-now-label">Now{nowDate ? ` · ${nowDate}` : ''}</span>
            <span className="then-now-score num">{rewatch.rating ?? '—'}</span>
            <p className={rewatch.notes?.trim() ? 'then-now-note' : 'then-now-note dim'}>
              {rewatch.notes?.trim() || 'Nothing written yet.'}
            </p>
            {rewatch.context?.trim() && <p className="then-now-note then-now-life">{rewatch.context.trim()}</p>}
          </div>
        </div>
      )}
      {!editing && showsAround && <AroundWatches type="rewatch" id={rewatch.id} />}
    </article>
  );
}

/** Rewatches tab: Then -> Now pairs, start, inline edit, and undoable delete (DESIGN §5.3). */
export function ShowRewatches({ series, selected }: { series: Series; selected: Release | null }) {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const rewatches = useApi<Rewatch[]>(paths.rewatches(series.id));
  const releases = releasesOf(series);
  const startParam = params.get('start') === '1';
  const [creating, setCreating] = useState(startParam);

  const defaultRelease = selected ?? releases[0] ?? null;

  const closeCreate = () => {
    setCreating(false);
    if (startParam) {
      const next = new URLSearchParams(params);
      next.delete('start');
      setParams(next, { replace: true });
    }
  };

  const create = async (draft: RewatchDraft) => {
    const picked = releases.find((r) => releaseKey(r) === draft.targetKey) ?? defaultRelease;
    const target = picked
      ? rewatchTargetPayload(picked)
      : { target_type: 'series' as const, target_id: series.id };
    await api.rewatches.create({
      ...target,
      start_date: draft.startDate || null,
      finish_date: draft.finishDate || null,
      rating: draft.rating ? Number(draft.rating) : null,
      notes: draft.notes.trim() || null,
      context: draft.context.trim() || null,
    });
    await refreshRewatches();
    toast('Rewatch saved');
    closeCreate();
  };

  return (
    <section className="rewatches-tab">
      <div className="rewatches-head">
        <h2>Rewatches</h2>
        {!creating && (
          <button type="button" className="btn" onClick={() => setCreating(true)}>
            + Start a rewatch
          </button>
        )}
      </div>

      {creating && (
        <div className="rewatch-card">
          <RewatchForm
            series={series}
            releases={releases}
            initial={{
              targetKey: defaultRelease ? releaseKey(defaultRelease) : `series-${series.id}`,
              startDate: today(),
              finishDate: '',
              rating: '',
              notes: '',
              context: '',
            }}
            submitLabel="Save rewatch"
            onSave={create}
            onCancel={closeCreate}
          />
        </div>
      )}

      <Async
        resource={rewatches}
        empty={
          creating ? null : (
            <>
              No rewatches yet.{' '}
              <button type="button" className="link-btn" onClick={() => setCreating(true)}>
                Start a rewatch
              </button>
            </>
          )
        }
        isEmpty={(list) => list.length === 0}
      >
        {(list) => (
          <div className="rewatches-list">
            {list.map((rewatch) => (
              <RewatchCard key={rewatch.id} rewatch={rewatch} series={series} />
            ))}
          </div>
        )}
      </Async>
    </section>
  );
}
