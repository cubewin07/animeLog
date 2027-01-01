import { GeneratedPortrait } from '../../ui/GeneratedPortrait';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { CharacterOverview, Gallery, Moment, MomentKind, Series } from '../../api/types';
import { coverOf } from '../../data/library';
import { useApi } from '../../data/useApi';
import { AddImagesTile } from '../../gallery/AddImagesTile';
import { altOf, refreshPictures, useGalleryViewer } from '../../gallery/useGalleryViewer';
import { useUpload } from '../../gallery/useUpload';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { Dialog } from '../../ui/Dialog';
import { Dropzone } from '../../ui/Dropzone';
import { LineIcon, CharacterIcon } from '../../ui/icons';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { TintedHero } from '../../ui/TintedHero';
import { Async, ErrorState, Loading } from '../../ui/states';
import { useToast } from '../../ui/Toast';
import { NotFound } from '../PlacePage';
import { EditCharacterDialog } from './EditCharacterDialog';
import '../show/show.css';
import '../../gallery/gallery.css';
import '../../moments/addButtons.css';
import { ImageTile } from '../../ui/ImageTile';
import { SLOT, bg, sized } from '../../ui/images';
import { usePageTitle } from '../../ui/usePageTitle';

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
                  style={bg(sized(item.thumb_url, SLOT.pick))}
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
  const [editing, setEditing] = useState(false);
  const show = useApi<Series>(paths.oneSeries(person.series));
  const showTintSeries = {
    title: show.data?.title ?? person.series_title,
    image_url: show.data ? coverOf(show.data) : null,
  };

  return (
    <TintedHero variant="full" bordered series={showTintSeries} className="show-hero-band">
      <div className="show-hero-inner show-hero is-character">
        {person.image_url ? (
          <div
            className="show-hero-cover is-portrait im"
            style={bg(sized(person.image_url, SLOT.hero))}
            role="img"
            aria-label={`${person.name} portrait`}
          />
        ) : (
          <button
            type="button"
            className="show-hero-cover is-portrait is-generated"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setChoosing(true)}
          >
            <GeneratedPortrait name={person.name} showTitle={person.series_title} decorative />
          </button>
        )}
        <div>
          <p className="eyebrow">
            <Link to={`/show/${person.series}`}>{person.series_title}</Link>
          </p>
          <h1>{person.name}</h1>
          <dl className="stats">
            {person.rank ? (
              <div>
                <dt>My ranking</dt>
                <dd className={person.rank === 1 ? 'is-first' : undefined}>#{person.rank}</dd>
              </div>
            ) : (
              <div>
                <dt>My ranking</dt>
                <dd className="stat-action">
                  <Link to={`/characters?place=character-${person.id}`}>Place them</Link>
                </dd>
              </div>
            )}
            {(
              [
                ['Moment', person.counts.character_moments + person.counts.scenes],
                ['Line', person.counts.lines],
                ['Image', person.counts.images],
              ] as const
            ).map(([word, count]) => (
              // "1 Line", "2 Lines": the label agrees with its number.
              <div key={word}>
                <dt>{count === 1 ? word : `${word}s`}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setChoosing(true)}>
              {person.image_url ? 'Change portrait' : 'Choose a portrait'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>
              Edit character
            </button>
          </div>
        </div>
        {choosing && <PortraitDialog person={person} onClose={() => setChoosing(false)} />}
        {editing && <EditCharacterDialog person={person} onClose={() => setEditing(false)} />}
      </div>
    </TintedHero>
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
                  <ImageTile
                    key={`${item.id}-${i}`}
                    url={item.thumb_url}
                    label={altOf(item)}
                    badge={person.cover_image === item.id ? 'Portrait' : null}
                    onOpen={() => viewer.show(data.results, i)}
                  />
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
  usePageTitle(overview.data?.name ?? (valid ? 'Character' : null));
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
    <main>
      <Hero person={person} />
      <div className="page show-content">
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
                    <MomentCard key={moment.id} moment={moment} onOpen={opener.open} showSeries={false} />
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
                    <MomentCard key={moment.id} moment={moment} onOpen={opener.open} showSeries={false} />
                  ))}
                </MomentGrid>
              )}
            </Async>
          </>
        )}

        {tab === 'gallery' && <GalleryTiles person={person} all />}
        {opener.element}
      </div>
    </main>
  );
}
