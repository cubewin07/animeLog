import { Link } from 'react-router-dom';
import { useShowProgress } from '../data/progressPref';
import { useProgression } from '../data/useProgression';

function LevelChipLink() {
  const { progress } = useProgression();
  if (!progress) return null;

  const { level } = progress.level;
  const { currentStreak } = progress.streak;

  return (
    <Link className="level-chip" to="/me">
      <b>Level {level}</b>
      {currentStreak > 0 && (
        <span className="level-chip-streak num">
          <span aria-hidden="true">·</span> {currentStreak}-day streak
        </span>
      )}
    </Link>
  );
}

/** Quiet top-bar level & streak chip linking to /me (hidden when Show XP and streak is off). */
export function LevelChip() {
  const [showProgress] = useShowProgress();
  if (!showProgress) return null;
  return <LevelChipLink />;
}
