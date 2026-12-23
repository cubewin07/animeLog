import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { CurvePoint, EpisodeCurve as Curve } from '../api/types';
import { episodeTicks, nearestEpisode, passName, runs, scoredCount } from '../data/reflection';
import './episodeCurve.css';

const HEIGHT = 190;
const PAD = { top: 14, right: 16, bottom: 26, left: 28 };

/** The width the chart has, so its text keeps its size on every screen. */
function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => setWidth(Math.max(240, box.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Your score for each episode, with every rewatch drawn over it. Unscored episodes are gaps. */
export function EpisodeCurve({ curve }: { curve: Curve }) {
  const [box, width] = useWidth(640);
  const [active, setActive] = useState<number | null>(null);
  const lines = [curve.first, ...curve.rewatches];
  if (scoredCount(curve) < 2) return null;

  const inner = width - PAD.left - PAD.right;
  const gap = curve.episodes > 1 ? inner / (curve.episodes - 1) : inner;
  const x = (episode: number) => PAD.left + (episode - 1) * gap;
  const y = (rating: number) => PAD.top + ((10 - rating) / 9) * (HEIGHT - PAD.top - PAD.bottom);
  // Dots would touch on a very long season: then only lone episodes get one.
  const crowded = gap < 11;
  const shown = lines.map((points, i) => ({ points, i, name: passName(i, lines.length) })).filter((l) => l.points.length);
  const at = (points: CurvePoint[], episode: number) => points.find((p) => p.episode === episode);

  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    setActive(nearestEpisode(curve, Math.round((event.clientX - left - PAD.left) / gap) + 1));
  };

  const scores = [...new Set(lines.flat().map((p) => p.episode))].sort((a, b) => a - b);

  return (
    <section className="curve">
      <div className="curve-head">
        <h2>How it felt</h2>
        <ul className="curve-legend">
          {shown.map((line) => (
            <li key={line.i}>
              <svg width="28" height="10" aria-hidden="true">
                <line className={`curve-line is-pass-${Math.min(line.i, 3)}`} x1="1" x2="27" y1="5" y2="5" />
              </svg>
              {line.name}
            </li>
          ))}
        </ul>
      </div>
      <div className="curve-plot" ref={box}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Your scores for ${scores.length} of ${curve.episodes} episodes. The table below has each one.`}
          onPointerMove={follow}
          onPointerDown={follow}
          onPointerLeave={() => setActive(null)}
        >
          {[1, 5, 10].map((rating) => (
            <g key={rating}>
              <line className="curve-grid" x1={PAD.left} x2={width - PAD.right} y1={y(rating)} y2={y(rating)} />
              <text className="curve-label num" x={PAD.left - 10} y={y(rating) + 4} textAnchor="end">
                {rating}
              </text>
            </g>
          ))}
          {episodeTicks(curve.episodes, inner / 60).map((episode) => (
            <text key={episode} className="curve-label num" x={x(episode)} y={HEIGHT - 6} textAnchor="middle">
              {episode}
            </text>
          ))}
          {active !== null && <line className="curve-cursor" x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {/* The first watch goes on top. */}
          {[...shown].reverse().map((line) => (
            <g key={line.i}>
              {runs(line.points).map((run) => (
                <g key={run[0].episode}>
                  {run.length > 1 && (
                    <polyline
                      className={`curve-line is-pass-${Math.min(line.i, 3)}`}
                      points={run.map((p) => `${x(p.episode)},${y(p.rating)}`).join(' ')}
                    />
                  )}
                  {run
                    .filter((p) => !crowded || run.length === 1 || p.episode === active)
                    .map((p) => (
                      <circle
                        key={p.episode}
                        className={`curve-dot ${line.i ? 'is-rewatch' : ''}`}
                        cx={x(p.episode)}
                        cy={y(p.rating)}
                        r={p.episode === active ? 5.5 : 4}
                      />
                    ))}
                </g>
              ))}
            </g>
          ))}
        </svg>
        {active !== null && (
          <div
            className={`curve-tip ${x(active) > width / 2 ? 'is-left' : ''}`}
            style={{ left: x(active) }}
            aria-hidden="true"
          >
            <b className="num">Episode {active}</b>
            {shown.map((line) => {
              const point = at(line.points, active);
              return (
                point && (
                  <span key={line.i}>
                    <span className="dim">{line.name}</span> <b className="num">{point.rating}/10</b>
                    {point.note && <span className="curve-tip-note">{point.note}</span>}
                  </span>
                )
              );
            })}
          </div>
        )}
      </div>
      <details className="curve-table">
        <summary>Scores as a table</summary>
        <div className="curve-table-scroll" role="region" aria-label="Episode scores" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Episode</th>
                {shown.map((line) => (
                  <th key={line.i} scope="col">
                    {line.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scores.map((episode) => (
                <tr key={episode}>
                  <th scope="row" className="num">
                    {episode}
                  </th>
                  {shown.map((line) => {
                    const point = at(line.points, episode);
                    return (
                      <td key={line.i}>
                        <b className="num">{point?.rating ?? '—'}</b> {point?.note && <span className="dim">{point.note}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
