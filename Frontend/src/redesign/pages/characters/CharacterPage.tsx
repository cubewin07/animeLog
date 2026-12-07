import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { CharacterOverview, Gallery, Moment, MomentKind } from '../../api/types';
import { useApi } from '../../data/useApi';
import { AddImagesTile } from '../../gallery/AddImagesTile';
import { altOf, refreshPictures, useGalleryViewer } from '../../gallery/useGalleryViewer';
import { useUpload } from '../../gallery/useUpload';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { Dialog } from '../../ui/Dialog';
import { Dropzone } from '../../ui/Dropzone';
import { LineIcon, CharacterIcon } from '../../ui/icons';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { Async, ErrorState, Loading } from '../../ui/states';
import { useToast } from '../../ui/Toast';
import { NotFound } from '../PlacePage';
import '../show/show.css';
import '../../gallery/gallery.css';
import '../../moments/addButtons.css';

const TABS = ['overview', 'moments', 'gallery'] as const;
type Tab = (typeof TABS)[number];

function firstName(name: string) {
  return name.split(/\s+/)[0] || name;
}

/** "Add a line by Okabe", "Add a moment for Okabe". */
function CharacterAdds({ person, onAdd }: { person: CharacterOverview; onAdd: (kind: MomentKind) => void }) {
  const name = firstName(person.name);
  return (
    <div className="adds">
      <button type="button" className="add-kind is-line" onClick={() => onAdd('LINE')}>
        <LineIcon />
        Add a line by {name}
      </button>
      <button type="button" className="add-kind is-character" onClick={() => onAdd('CHARACTER')}>
        <CharacterIcon />
        Add a moment for {name}
      </button>
    </div>
  );
}

function PortraitDialog({ person, onClose }: { person: CharacterOverview; onClose: () => void }) {
  const toast = useToast();
  const gallery = useApi<Gallery>(paths.characterGallery(person.id));
  const { upload, uploading } = useUpload();
  const [busy, setBusy] = useState(false);

  const choose = async (imageId: number) => {
    setBusy(true);
    try {
      await api.characters.setPortrait(person.id, imageId);
      await refreshPictures();
      toast(`${person.name}'s portrait changed`);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog size="wide" title={`Choose a portrait for ${person.name}`} onClose={onClose}>
      <p className="dim">Any image saved to {person.name} or to one of their moments.</p>
      <Async resource={gallery}>
        {(data) => (
          <div className="pick-grid is-portraits" role="group" aria-label="Portrait">
            {data.results.map((item, i) => {
              const chosen = person.cover_image === item.id;
              return (
                <button
                  key={`${item.id}-${i}`}
                  type="button"
                  className="pick-tile im"
                  style={item.thumb_url ? { backgroundImage: `url(${item.thumb_url})` } : undefined}
                  aria-pressed={chosen}
                  aria-label={chosen ? 'The portrait' : `Use ${altOf(item)} as the portrait`}
                  disabled={busy}
                  onClick={() => !chosen && void choose(item.id)}
                >
                  {chosen && <span className="pick-badge">Portrait</span>}
                </button>
              );
            })}
          </div>
        )}
      </Async>
      <Dropzone
        disabled={uploading}
        onFiles={(files) => void upload(files, { series: person.series, character: person.id }, person.name)}
      >
        Drop or paste images here, or click to choose. They're saved to {person.name}.
      </Dropzone>
    </Dialog>
  );
}

function Hero({ person }: { person: CharacterOverview }) {
  const [choosing, setChoosing] = useState(false);
  return (
    <section className="show-hero is-character">
      {person.image_url ? (
        <div
          className="show-hero-cover is-portrait im"
          style={{ backgroundImage: `url(${person.image_url})` }}
          role="img"
          aria-label={`${person.name} portrait`}
        />
      ) : (
        <button type="button" className="show-hero-cover is-portrait hold" onClick={() => setChoosing(true)}>
          + Add a portrait
        </button>
      )}
      <div>
        <p className="eyebrow">
          <Link to={`/show/${person.series}`}>{person.series_title}</Link>
        </p>
        <h1>{person.name}</h1>
        <dl className="stats">
          <div>
            <dt>My ranking</dt>
            <dd>{person.rank ? `#${person.rank}` : '—'}</dd>
          </div>
          <div>
            <dt>Moments</dt>
            <dd>{person.counts.character_moments + person.counts.scenes}</dd>
          </div>
          <div>
            <dt>Lines</dt>
            <dd>{person.counts.lines}</dd>
          </div>
          <div>
            <dt>Images</dt>
            <dd>{person.counts.images}</dd>
          </div>
        </dl>
        <div className="actions">
          <button type="button" className="btn" onClick={() => setChoosing(true)}>
            Change portrait
          </button>
          <Link className="btn btn-quiet" to="/characters">
            All characters
          </Link>
        </div>
      </div>
      {choosing && <PortraitDialog person={person} onClose={() => setChoosing(false)} />}
    </section>
  );
}

function GalleryTiles({ person, all }: { person: CharacterOverview; all: boolean }) {
  const gallery = useApi<Gallery>(paths.characterGallery(person.id));
  const viewer = useGalleryViewer();
  const { upload, uploading } = useUpload();
  const save = (files: File[]) => void upload(files, { series: person.series, character: person.id }, person.name);
  return (
    <>
      {all && (
        <div className="show-drop">
          <Dropzone catchPaste={!viewer.isOpen} disabled={uploading} onFiles={save}>
            {uploading ? 'Saving…' : `Drop images here, paste, or click to choose. They're saved to ${person.name}.`}
          </Dropzone>
        </div>
      )}
      <Async resource={gallery}>
        {(data) => {
          const items = all ? data.results : data.results.slice(0, 5);
          return (
            <>
              {all && items.length === 0 && <p className="empty">No images of {person.name} yet.</p>}
              <div className="tiles">
                {items.map((item, i) => (
                  <button
                    key={`${item.id}-${i}`}
                    type="button"
                    className="tile im"
                    style={item.thumb_url ? { backgroundImage: `url(${item.thumb_url})` } : undefined}
                    aria-label={altOf(item)}
                    onClick={() => viewer.show(data.results, i)}
                  >
                    {person.cover_image === item.id && <span className="tile-badge">Portrait</span>}
                  </button>
                ))}
                {!all && <AddImagesTile onFiles={save} />}
              </div>
            </>
          );
        }}
      </Async>
      {viewer.element}
    </>
  );
}

/** /character/:id[/moments|gallery]: works like a show page (README §3 Characters). */
export function CharacterPage() {
  const params = useParams();
  const id = params.characterId ?? '';
  const sub = (params['*'] ?? '').split('/')[0];
  const valid = /^\d+$/.test(id) && (sub === '' || (TABS as readonly string[]).includes(sub));
  const tab: Tab = (TABS as readonly string[]).includes(sub) ? (sub as Tab) : 'overview';
  const overview = useApi<CharacterOverview>(valid ? paths.character(Number(id)) : null);
  const moments = useApi<Moment[]>(valid && tab === 'moments' ? paths.characterMoments(Number(id)) : null);
  const opener = useMomentOpener();

  if (!valid) return <NotFound />;
  if (overview.pending) {
    return (
      <main className="page">
        <Loading label="Loading the character" lines={5} />
      </main>
    );
  }
  if (!overview.data) {
    return (
      <main className="page">
        <h1>Character</h1>
        <ErrorState error={overview.error} onRetry={() => void overview.reload()} />
      </main>
    );
  }

  const person = overview.data;
  const add = (kind: MomentKind) =>
    opener.create({ kind, series: person.series, seriesTitle: person.series_title, who: person.name });
  const counts: Record<Tab, number | undefined> = {
    overview: undefined,
    moments: person.counts.moments,
    gallery: person.counts.images,
  };
  const label: Record<Tab, string> = { overview: 'Overview', moments: 'Moments', gallery: 'Gallery' };

  return (
    <main className="page">
      <Hero person={person} />
      <nav className="section-tabs" aria-label="Character sections">
        {TABS.map((key) => (
          <Link
            key={key}
            to={key === 'overview' ? `/character/${person.id}` : `/character/${person.id}/${key}`}
            aria-current={tab === key ? 'page' : undefined}
          >
            {label[key]}
            {counts[key] !== undefined && <span className="dim num">{counts[key]}</span>}
          </Link>
        ))}
      </nav>

      {tab === 'overview' && (
        <>
          {person.why && (
            <section>
              <h2>Why they matter</h2>
              <p className="quote">{person.why}</p>
            </section>
          )}
          <section>
            <h2>
              Moments{' '}
              {person.counts.moments > 3 && (
                <Link to={`/character/${person.id}/moments`}>All {person.counts.moments}</Link>
              )}
            </h2>
            {person.best_moments.length ? (
              <MomentGrid>
                {person.best_moments.slice(0, 3).map((moment) => (
                  <MomentCard key={moment.id} moment={moment} onOpen={opener.open} />
                ))}
              </MomentGrid>
            ) : (
              <p className="empty">Nothing saved about {person.name} yet.</p>
            )}
            <CharacterAdds person={person} onAdd={add} />
          </section>
          <section>
            <h2>
              Gallery{' '}
              {person.counts.images > 5 && (
                <Link to={`/character/${person.id}/gallery`}>All {person.counts.images} images</Link>
              )}
            </h2>
            <GalleryTiles person={person} all={false} />
          </section>
        </>
      )}

      {tab === 'moments' && (
        <>
          <CharacterAdds person={person} onAdd={add} />
          <Async
            resource={moments}
            empty={`Nothing saved about ${person.name} yet.`}
            isEmpty={(list) => list.length === 0}
          >
            {(list) => (
              <MomentGrid>
                {list.map((moment) => (
                  <MomentCard key={moment.id} moment={moment} onOpen={opener.open} />
                ))}
              </MomentGrid>
            )}
          </Async>
        </>
      )}

      {tab === 'gallery' && <GalleryTiles person={person} all />}
      {opener.element}
    </main>
  );
}
