import { Navigate, useNavigate, useParams } from "react-router-dom";
import { paths } from "../api/endpoints";
import type { RankKindSlug, RankTarget, Series } from "../api/types";
import { rankingLine } from "../data/library";
import { useApi } from "../data/useApi";
import { RankingBoard } from "../rankings/RankingBoard";
import { MetaLine } from "../ui/MetaLine";
import { usePageTitle } from "../ui/usePageTitle";

const KINDS: { slug: RankKindSlug; label: string }[] = [
  { slug: "anime", label: "Anime" },
  { slug: "scene", label: "Scenes" },
  { slug: "line", label: "Lines" },
  { slug: "character-moment", label: "Character moments" },
];

/** Favorites: one all-time order per kind, seen whole, by genre or through your own lists (README §3, §5). */
export function FavoritesPage() {
  usePageTitle("Favorites");
  const { kind = "anime" } = useParams();
  const navigate = useNavigate();
  const current = KINDS.find((k) => k.slug === kind);
  const shows = useApi<Series[]>(paths.series());
  if (!current) return <Navigate to="/favorites/anime" replace />;

  // Anime rows carry your score, genres and length, so deciding an order needs no second tab.
  const showLine = (target: RankTarget) => {
    const show =
      target.type === "series"
        ? shows.data?.find((s) => s.id === target.id)
        : undefined;
    return show ? (
      <small className="rank-facts">
        <MetaLine parts={rankingLine(show)} />
      </small>
    ) : null;
  };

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
      <RankingBoard
        key={current.slug}
        kind={current.slug}
        detail={current.slug === "anime" ? showLine : undefined}
      />
    </main>
  );
}
