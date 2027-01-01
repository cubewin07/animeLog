import { GeneratedPortrait } from '../../ui/GeneratedPortrait';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paths } from '../../api/endpoints';
import type { Character, Moment, Ranking, Series } from '../../api/types';
import { coverOf } from '../../data/library';
import { useApi } from '../../data/useApi';
import { RankingBoard } from '../../rankings/RankingBoard';
import { Select } from '../../ui/Select';
import { Async } from '../../ui/states';
import { NewCharacterDialog } from './NewCharacterDialog';
import '../library.css';
import './characters.css';
import { SLOT, bg, sized, useLazyBackground } from '../../ui/images';
import { usePageTitle } from '../../ui/usePageTitle';

type Sort = 'rank' | 'most' | 'az';

export interface CharacterCounts {
  moments: number;
  lines: number;
}

/** Moments and lines per character, from every moment you saved. */
export function countsByCharacter(moments: Moment[] | undefined) {
  const counts = new Map<number, CharacterCounts>();
  for (const moment of moments ?? []) {
    for (const person of moment.characters) {
      const entry = counts.get(person.id) ?? { moments: 0, lines: 0 };
      if (moment.kind === 'LINE') entry.lines += 1;
      else entry.moments += 1;
      counts.set(person.id, entry);
    }
  }
  return counts;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function CharacterCard({ person, counts }: { person: Character; counts: CharacterCounts }) {
  const [ref, style] = useLazyBackground<HTMLSpanElement>(sized(person.image_url, SLOT.wall));
  const more = (
    <span className="show-card-more" aria-hidden="true">
      {person.why && <span className="show-card-quote">{person.why}</span>}
      <span>
        {plural(counts.moments, 'moment')} · {plural(counts.lines, 'line')} · {plural(person.images.length, 'image')}
      </span>
    </span>
  );
  return (
    <Link className="show-card is-portrait" to={`/character/${person.id}`}>
      {person.image_url ? (
        <span ref={ref} className="show-card-cover im" style={style} role="img" aria-label={person.name}>
          {more}
        </span>
      ) : (
        <GeneratedPortrait name={person.name} showTitle={person.series_title} className="show-card-cover">
          {more}
        </GeneratedPortrait>
      )}
      <b className="show-card-name">{person.name}</b>
      <span className="show-card-line">{person.series_title}</span>
    </Link>
  );
}

function AllCharacters({ onAdd }: { onAdd: () => void }) {
  const [params, setParams] = useSearchParams();
  const people = useApi<Character[]>(paths.characters());
  const shows = useApi<Series[]>(paths.series());
  const ranking = useApi<Ranking>(paths.ranking('character'));
  const moments = useApi<Moment[]>(paths.moments());
  const show = Number(params.get('show')) || null;
  const sort = (['most', 'az'].includes(params.get('sort') ?? '') ? params.get('sort') : 'rank') as Sort;
  const counts = useMemo(() => countsByCharacter(moments.data), [moments.data]);
  const ranks = useMemo(
    () => new Map((ranking.data?.entries ?? []).map((e) => [e.target.id, e.rank] as const)),
    [ranking.data]
  );

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const none = { moments: 0, lines: 0 };

  return (
    <Async resource={people}>
      {(list) => {
        const visible = list.filter((p) => !show || p.series === show);
        const total = (p: Character) => (counts.get(p.id)?.moments ?? 0) + (counts.get(p.id)?.lines ?? 0);
        visible.sort((a, b) => {
          if (sort === 'az') return a.name.localeCompare(b.name);
          if (sort === 'most') return total(b) - total(a) || a.name.localeCompare(b.name);
          return (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity) || a.name.localeCompare(b.name);
        });
        return (
          <>
            <div className="toolbar">
              <div className="actions">
                <label className="visually-hidden" htmlFor="characters-show">
                  Show
                </label>
                <Select
                  id="characters-show"
                  value={show ? String(show) : ''}
                  onChange={(next) => set('show', next)}
                  searchable
                  searchPlaceholder="Search shows…"
                  clearable
                  clearValue=""
                  clearLabel="Show all shows"
                  menuMinWidth={260}
                  options={[
                    { value: '', label: 'All shows' },
                    ...(shows.data ?? []).map((s) => {
                      const cover = coverOf(s);
                      return {
                        value: String(s.id),
                        label: s.title,
                        keywords: [s.japanese_title, s.romaji_title].filter(Boolean).join(' '),
                        leading: (
                          <span
                            className="cselect-swatch"
                            style={cover ? bg(sized(cover, SLOT.small)) : undefined}
                          />
                        ),
                      };
                    }),
                  ]}
                />
                <label className="visually-hidden" htmlFor="characters-sort">
                  Sort
                </label>
                <Select
                  id="characters-sort"
                  value={sort}
                  onChange={(next) => set('sort', next === 'rank' ? '' : next)}
                  searchable={false}
                  menuMinWidth={220}
                  options={[
                    { value: 'rank', label: 'Sort by my ranking', description: 'Your character order' },
                    { value: 'most', label: 'Sort by most moments', description: 'Moments & lines saved' },
                    { value: 'az', label: 'Sort A–Z', description: 'Alphabetical' },
                  ]}
                />
              </div>
            </div>
            <div className="wall">
              {visible.map((person) => (
                <CharacterCard key={person.id} person={person} counts={counts.get(person.id) ?? none} />
              ))}
              <button type="button" className="show-card is-portrait character-add" onClick={onAdd}>
                <span className="show-card-cover hold">+ Add a character</span>
              </button>
            </div>
          </>
        );
      }}
    </Async>
  );
}

/** Characters: your ranking (default) or a wall of everyone, plus + Add a character (README §3). */
export function CharactersPage() {
  usePageTitle('Characters');
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'all' ? 'all' : 'rank';
  const people = useApi<Character[]>(paths.characters());
  const ranking = useApi<Ranking>(paths.ranking('character'));
  const [adding, setAdding] = useState(false);
  const why = useMemo(() => new Map((people.data ?? []).map((p) => [p.id, p.why] as const)), [people.data]);
  const series = Number(params.get('series')) || Number(params.get('show')) || undefined;

  const choose = (next: 'rank' | 'all') => setParams(next === 'all' ? { view: 'all' } : {}, { replace: false });

  return (
    <main className="page">
      <div className="page-head">
        <h1>Characters</h1>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          + Add a character
        </button>
      </div>
      <div className="toolbar">
        <div className="segments" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'rank'} onClick={() => choose('rank')}>
            My ranking <span className="dim num">{ranking.data?.entries.length ?? ''}</span>
          </button>
          <button type="button" aria-pressed={view === 'all'} onClick={() => choose('all')}>
            All characters <span className="dim num">{people.data?.length ?? ''}</span>
          </button>
        </div>
      </div>
      {view === 'rank' ? (
        <RankingBoard
          kind="character"
          bySeries
          detail={(target) => {
            const text = why.get(target.id);
            return text ? <span className="rank-why">{text}</span> : null;
          }}
        />
      ) : (
        <AllCharacters onAdd={() => setAdding(true)} />
      )}
      {adding && <NewCharacterDialog series={series} onClose={() => setAdding(false)} />}
    </main>
  );
}
