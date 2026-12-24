import { useId, useState, type ReactNode } from 'react';
import { paths } from '../api/endpoints';
import type { Genre } from '../api/types';
import { useApi } from '../data/useApi';
import { CloseIcon } from '../ui/icons';
import { DateField } from '../ui/DateField';
import { Select } from '../ui/Select';
import { QuestionButton } from '../ui/QuestionButton';
import { StatusDot } from '../ui/StatusDot';
import { STATUSES, withStatus, type AnimeStatus, type ReleaseDraft, type ReleaseErrors } from './titles';

function Field({ label, error, children, id }: { label: string; error?: string; children: ReactNode; id: string }) {
  return (
    <div className="title-field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

/**
 * The season / movie fields. `full` adds dates, score and the lesson, which
 * matter when editing but would only crowd the Add show form.
 */
export function ReleaseFields({
  draft,
  errors,
  onChange,
  full = false,
  seriesId,
}: {
  draft: ReleaseDraft;
  errors: ReleaseErrors;
  onChange: (next: ReleaseDraft) => void;
  full?: boolean;
  /** The show it belongs to, for questions about it. */
  seriesId?: number;
}) {
  const id = useId();
  const season = draft.type === 'season';
  const set = (patch: Partial<ReleaseDraft>) => onChange({ ...draft, ...patch });
  const unit = season ? 'Episodes' : 'Minutes';

  return (
    <div className="title-fields">
      <div className={`title-grid ${season ? 'is-season' : ''}`}>
        <Field id={`${id}-title`} label={season ? 'Season name' : 'Movie name'} error={errors.title}>
          <input
            id={`${id}-title`}
            className="field"
            value={draft.title}
            aria-invalid={Boolean(errors.title)}
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        {season && (
          <Field id={`${id}-number`} label="Season no." error={errors.number}>
            <input
              id={`${id}-number`}
              className="field num"
              inputMode="numeric"
              value={draft.number}
              aria-invalid={Boolean(errors.number)}
              onChange={(event) => set({ number: event.target.value })}
            />
          </Field>
        )}
      </div>

      <div className="title-grid is-three">
        <Field id={`${id}-status`} label="Status">
          <Select
            id={`${id}-status`}
            value={draft.status}
            searchable={false}
            onChange={(next) => onChange(withStatus(draft, next as AnimeStatus))}
            options={STATUSES.map((status) => ({
              value: status.value,
              label: status.label,
              leading: <StatusDot status={status.value} label="" />,
            }))}
          />
        </Field>
        <Field id={`${id}-progress`} label={season ? 'Episodes watched' : 'Minutes watched'} error={errors.progress}>
          <input
            id={`${id}-progress`}
            className="field num"
            inputMode="numeric"
            value={draft.progress}
            aria-invalid={Boolean(errors.progress)}
            onChange={(event) => set({ progress: event.target.value })}
          />
        </Field>
        <Field id={`${id}-total`} label={`${unit} in all`} error={errors.total}>
          <input
            id={`${id}-total`}
            className="field num"
            inputMode="numeric"
            placeholder="Not known yet"
            value={draft.total}
            aria-invalid={Boolean(errors.total)}
            onChange={(event) => set({ total: event.target.value })}
          />
        </Field>
      </div>

      {full && (
        <>
          <div className="title-grid is-three">
            <Field id={`${id}-start`} label="Started">
              <DateField
                id={`${id}-start`}
                value={draft.startDate}
                onChange={(next) => set({ startDate: next })}
              />
            </Field>
            <Field id={`${id}-finish`} label="Finished" error={errors.finishDate}>
              <DateField
                id={`${id}-finish`}
                value={draft.finishDate}
                aria-invalid={Boolean(errors.finishDate)}
                onChange={(next) => set({ finishDate: next })}
              />
            </Field>
            <Field id={`${id}-score`} label="Score">
              <Select
                id={`${id}-score`}
                value={draft.rating}
                searchable={false}
                clearable
                clearValue=""
                clearLabel="Clear score"
                onChange={(next) => set({ rating: next })}
                options={[
                  { value: '', label: 'No score' },
                  ...Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => ({
                    value: String(n),
                    label: `${n} / 10`,
                  })),
                ]}
              />
            </Field>
          </div>
          <Field id={`${id}-notes`} label="What it left me with">
            <textarea
              id={`${id}-notes`}
              className="field"
              rows={3}
              value={draft.notes}
              onChange={(event) => set({ notes: event.target.value })}
            />
            <QuestionButton kind="lesson" value={draft.notes} series={seriesId} />
          </Field>
          <Field id={`${id}-letter`} label="Letter to yourself, from when you started">
            <textarea
              id={`${id}-letter`}
              className="field"
              rows={3}
              value={draft.expectation}
              onChange={(event) => set({ expectation: event.target.value })}
            />
            <QuestionButton kind="letter" value={draft.expectation} series={seriesId} />
          </Field>
          <Field id={`${id}-context`} label="Your life at the time">
            <textarea
              id={`${id}-context`}
              className="field"
              rows={2}
              value={draft.context}
              placeholder="Who you watched with, where, what was going on…"
              onChange={(event) => set({ context: event.target.value })}
            />
          </Field>
        </>
      )}
    </div>
  );
}

/** Genres as chips you can take off, plus a field to add one (existing names are suggested). */
export function GenrePicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const id = useId();
  const genres = useApi<Genre[]>(paths.genres());
  const [typed, setTyped] = useState('');
  const add = () => {
    const name = typed.trim();
    if (!name) return;
    const known = genres.data?.find((g) => g.name.toLowerCase() === name.toLowerCase())?.name ?? name;
    if (!value.some((v) => v.toLowerCase() === known.toLowerCase())) onChange([...value, known]);
    setTyped('');
  };

  return (
    <div className="title-field">
      <label className="label" htmlFor={`${id}-genre`}>
        Genres
      </label>
      {value.length > 0 && (
        <ul className="genre-chips" aria-label="Genres">
          {value.map((name) => (
            <li key={name}>
              {name}
              <button
                type="button"
                aria-label={`Remove ${name}`}
                onClick={() => onChange(value.filter((other) => other !== name))}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mal-row">
        <input
          id={`${id}-genre`}
          className="field"
          list={`${id}-known`}
          value={typed}
          placeholder="Add a genre"
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn" disabled={!typed.trim()} onClick={add}>
          Add
        </button>
      </div>
      <datalist id={`${id}-known`}>
        {(genres.data ?? []).map((g) => (
          <option key={g.id} value={g.name} />
        ))}
      </datalist>
    </div>
  );
}
