import type { RouteObject } from 'react-router-dom';
import { CharacterPage } from './pages/characters/CharacterPage';
import { CharactersPage } from './pages/characters/CharactersPage';
import { GalleryPage } from './gallery/GalleryPage';
import { KitPage } from './pages/KitPage';
import { LibraryPage } from './pages/LibraryPage';
import { NotFound, PlacePage } from './pages/PlacePage';
import { ShowPage } from './pages/show/ShowPage';
import { WatchingPage } from './pages/WatchingPage';
import { WatchPage } from './pages/WatchPage';
import { Layout } from './shell/Layout';
import { Search } from './shell/Search';
import { ToastProvider } from './ui/Toast';

const soon = (title: string) => <PlacePage title={title} lede="This page is built in Stage 5." />;

export const routes: RouteObject[] = [
  {
    element: (
      <ToastProvider>
        <Layout search={<Search />} />
      </ToastProvider>
    ),
    children: [
      { path: '/', element: <WatchingPage /> },
      { path: '/watch/:sessionId', element: <WatchPage /> },
      { path: '/library', element: <LibraryPage /> },
      { path: '/show/:showId/*', element: <ShowPage /> },
      { path: '/characters', element: <CharactersPage /> },
      { path: '/character/:characterId/*', element: <CharacterPage /> },
      { path: '/gallery/:showId?', element: <GalleryPage /> },
      { path: '/favorites/*', element: soon('Favorites') },
      { path: '/notes', element: soon('Notes') },
      { path: '/kit', element: <KitPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
