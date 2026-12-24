import { useState } from 'react';
import { paths } from '../../api/endpoints';
import type { ThenAndNow as Passes } from '../../api/types';
import { changeLabel, driftLine, passName } from '../../data/reflection';
import { formatWatchDate } from '../../data/rewatches';
import { useApi } from '../../data/useApi';
import { Dialog } from '../../ui/Dialog';
import { Async } from '../../ui/states';

interface Target {
  type: 'season' | 'movie';
  id: number;
  episode?: number | null;
}

function ThenAndNowDialog({ target, onClose }: { target: Target; onClose: () => void }) {
  const passes = useApi<Passes>(paths.thenAndNow(target.type, target.id, target.episode));
  return (
    <Dialog title={passes.data ? `Then and now · ${passes.data.title}` : 'Then and now'} size="wide" onClose={onClose}>
      <Async resource={passes}>
        {(data) => {
          const drift = driftLine(data.drift, data.passes.length - 1);
          return (
            <>
              {drift && <p className="passes-drift num">{drift}</p>}
              <ol className="passes">
                {data.passes.map((pass, i) => {
                  const change = changeLabel(pass.change);
                  const date = formatWatchDate(pass.date);
                  return (
                    <li key={pass.rewatch ?? 'first'}>
                      <h3>{passName(i, data.passes.length)}</h3>
                      <span className="dim then-now-label">{date ?? 'No date'}</span>
                      <span className="then-now-score num">
                        {pass.rating ?? '—'}
                        {change && <span className="passes-change"> {change}</span>}
                      </span>
                      <p className={pass.notes.trim() ? 'then-now-note' : 'then-now-note dim'}>
                        {pass.notes.trim() || (i ? 'Nothing written yet.' : 'No original note saved.')}
                      </p>
                      {pass.context.trim() && <p className="then-now-note then-now-life">{pass.context.trim()}</p>}
                    </li>
                  );
                })}
              </ol>
            </>
          );
        }}
      </Async>
    </Dialog>
  );
}

/** Opens every pass of a season, movie or episode side by side. */
export function ThenAndNowButton({ target, what }: { target: Target; what: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-quiet" onClick={() => setOpen(true)}>
        Then and now<span className="visually-hidden">: {what}</span>
      </button>
      {open && <ThenAndNowDialog target={target} onClose={() => setOpen(false)} />}
    </>
  );
}
