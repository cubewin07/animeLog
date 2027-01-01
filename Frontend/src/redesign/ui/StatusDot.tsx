import type { ShowStatus } from '../data/library';
import type { AnimeStatus } from '../titles/titles';
import './statusDot.css';

export type AnyStatus = AnimeStatus | ShowStatus | string;

type CanonicalStatus = 'WATCHING' | 'COMPLETED' | 'PLAN_TO_WATCH' | 'ON_HOLD' | 'DROPPED';

const STATUS_INFO: Record<CanonicalStatus, { label: string }> = {
  WATCHING: { label: 'Watching' },
  COMPLETED: { label: 'Finished' },
  PLAN_TO_WATCH: { label: 'Plan to watch' },
  ON_HOLD: { label: 'On hold' },
  DROPPED: { label: 'Dropped' },
};

function normalizeStatus(status: AnyStatus): CanonicalStatus | null {
  switch (status) {
    case 'WATCHING':
    case 'watching':
      return 'WATCHING';
    case 'COMPLETED':
    case 'finished':
      return 'COMPLETED';
    case 'PLAN_TO_WATCH':
    case 'plan_to_watch':
    case 'planned':
      return 'PLAN_TO_WATCH';
    case 'ON_HOLD':
    case 'on_hold':
    case 'paused':
      return 'ON_HOLD';
    case 'DROPPED':
    case 'dropped':
      return 'DROPPED';
    default:
      return null;
  }
}

function Mark({ kind }: { kind: CanonicalStatus | null }) {
  return (
    <svg
      className={`status-dot-mark${kind === 'WATCHING' ? ' is-watching' : ''}`}
      width="10"
      height="10"
      viewBox="0 0 10 10"
      aria-hidden="true"
    >
      {kind === 'WATCHING' || kind === 'COMPLETED' ? (
        <circle cx="5" cy="5" r="4" fill="currentColor" />
      ) : kind === 'PLAN_TO_WATCH' ? (
        <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      ) : kind === 'ON_HOLD' ? (
        <>
          <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M 5 1.5 A 3.5 3.5 0 0 0 5 8.5 Z" fill="currentColor" />
        </>
      ) : kind === 'DROPPED' ? (
        <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.4 1.6" />
      ) : (
        <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  );
}

export interface StatusDotProps {
  status: AnyStatus;
  label?: string;
  className?: string;
}

/** Shape + visible word for any AnimeStatus or ShowStatus (DESIGN §4). */
export function StatusDot({ status, label, className }: StatusDotProps) {
  const kind = normalizeStatus(status);
  const word = label ?? (kind ? STATUS_INFO[kind].label : status);
  return (
    <span className={className ? `status-dot ${className}` : 'status-dot'}>
      <Mark kind={kind} />
      <span>{word}</span>
    </span>
  );
}
