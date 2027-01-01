import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { paths } from '../../api/endpoints';
import type { Moment, MomentKind, Series } from '../../api/types';
import { useApi } from '../../data/useApi';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { AddButtons } from '../../moments/AddButtons';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { Async } from '../../ui/states';

const FILTERS: { key: 'all' | MomentKind; param: string; label: string }[] = [
  { key: 'all', param: '', label: 'All' },
  { key: 'SCENE', param: 'scenes', label: 'Scenes' },
  { key: 'LINE', param: 'lines', label: 'Lines' },
  { key: 'CHARACTER', param: 'characters', label: 'Characters' },
];

/** Every moment from the show, by kind. `?moment=ID` (from search) opens that one. */
export function ShowMoments({ series }: { series: Series }) {
  const [params, setParams] = useSearchParams();
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const opener = useMomentOpener();
  const filter = FILTERS.find((f) => f.param && f.param === params.get('kind')) ?? FILTERS[0];
  const wanted = Number(params.get('moment'));
  const { open } = opener;

  useEffect(() => {
    if (!wanted || !moments.data) return;
    const moment = moments.data.find((m) => m.id === wanted);
    if (moment) open(moment);
    const next = new URLSearchParams(params);
    next.delete('moment');
    setParams(next, { replace: true });
  }, [wanted, moments.data, open, params, setParams]);

  const choose = (param: string) => {
    const next = new URLSearchParams(params);
    if (param) next.set('kind', param);
    else next.delete('kind');
    setParams(next, { replace: true });
  };

  return (
    <>
      <AddButtons onAdd={(kind) => opener.create({ kind, series: series.id, seriesTitle: series.title })} />
      <Async
        resource={moments}
        empty="Nothing saved from this show yet."
        isEmpty={(list) => list.length === 0}
      >
        {(list) => {
          const shown = filter.key === 'all' ? list : list.filter((m) => m.kind === filter.key);
          const count = (key: 'all' | MomentKind) =>
            key === 'all' ? list.length : list.filter((m) => m.kind === key).length;
          return (
            <>
              <div className="toolbar">
                <div className="segments" role="group" aria-label="Kind">
                  {FILTERS.map((f) => (
                    <button key={f.key} type="button" aria-pressed={filter.key === f.key} onClick={() => choose(f.param)}>
                      {f.label} <span className="dim num">{count(f.key)}</span>
                    </button>
                  ))}
                </div>
              </div>
              {shown.length ? (
                <MomentGrid>
                  {shown.map((moment) => (
                    <MomentCard key={moment.id} moment={moment} onOpen={opener.open} showSeries={false} />
                  ))}
                </MomentGrid>
              ) : (
                <p className="empty">None of these yet.</p>
              )}
            </>
          );
        }}
      </Async>
      {opener.element}
    </>
  );
}
