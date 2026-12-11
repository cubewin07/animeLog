import type { ReactNode } from 'react';
import { describeError } from '../api/http';
import type { ApiResource } from '../data/useApi';

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <span>{describeError(error)}</span>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Placeholder blocks while something loads. `label` is read out to screen readers. */
export function Loading({ label = 'Loading', lines = 3, height = 18 }: { label?: string; lines?: number; height?: number }) {
  return (
    <div role="status" aria-busy="true" style={{ display: 'grid', gap: 10, padding: '8px 0' }}>
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ height, width: `${100 - i * 14}%` }} />
      ))}
    </div>
  );
}

interface AsyncProps<T> {
  resource: ApiResource<T>;
  children: (data: T) => ReactNode;
  loading?: ReactNode;
  /** Shown instead of children when `isEmpty(data)` is true; null shows nothing. */
  empty?: ReactNode;
  isEmpty?: (data: T) => boolean;
}

/**
 * The three states every list and form needs (Frontend/AGENTS.md): loading, error, data.
 * An error after data was shown keeps the data and adds the error above it.
 */
export function Async<T>({ resource, children, loading, empty, isEmpty }: AsyncProps<T>) {
  const { data, error, pending, reload } = resource;
  if (pending) return <>{loading ?? <Loading />}</>;
  if (data === undefined) return <ErrorState error={error} onRetry={() => void reload()} />;
  return (
    <>
      {error !== undefined && <ErrorState error={error} onRetry={() => void reload()} />}
      {empty !== undefined && isEmpty?.(data) ? (empty === null ? null : <p className="empty">{empty}</p>) : children(data)}
    </>
  );
}
