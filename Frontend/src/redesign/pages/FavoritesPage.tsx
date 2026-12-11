import { Navigate, useNavigate, useParams } from 'react-router-dom';
import type { RankKindSlug } from '../api/types';
import { RankingBoard } from '../rankings/RankingBoard';

const KINDS: { slug: RankKindSlug; label: string }[] = [
  { slug: 'anime', label: 'Anime' },
  { slug: 'scene', label: 'Scenes' },
  { slug: 'line', label: 'Lines' },
  { slug: 'character-moment', label: 'Character moments' },
];

/** Favorites: one all-time order per kind, seen whole, by genre or through your own lists (README §3, §5). */
export function FavoritesPage() {
  const { kind = 'anime' } = useParams();
  const navigate = useNavigate();
  const current = KINDS.find((k) => k.slug === kind);
  if (!current) return <Navigate to="/favorites/anime" replace />;

  return (
    <main className="page">
      <h1>Favorites</h1>
      <div className="toolbar">
        <div className="segments" role="group" aria-label="What to rank">
          {KINDS.map((k) => (
            <button
              key={k.slug}
              type="button"
              aria-pressed={k.slug === current.slug}
              onClick={() => navigate(`/favorites/${k.slug}`)}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <RankingBoard key={current.slug} kind={current.slug} />
    </main>
  );
}
