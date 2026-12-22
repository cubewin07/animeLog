import { SLOT, sized, useLazyBackground } from './images';

/** One square in a gallery grid (show, character, overview). Loads as it nears the screen. */
export function ImageTile({
  url,
  label,
  badge,
  onOpen,
}: {
  url: string | null;
  label: string;
  badge?: string | null;
  onOpen: () => void;
}) {
  const [ref, style] = useLazyBackground<HTMLButtonElement>(sized(url, SLOT.tile));
  return (
    <button
      ref={ref}
      type="button"
      className="tile im"
      style={style}
      aria-label={badge ? `${label}, ${badge}` : label}
      onClick={onOpen}
    >
      {badge && <span className="tile-badge">{badge}</span>}
    </button>
  );
}
