import type { RouteObject } from 'react-router-dom';
import { GalleryPage } from './gallery/GalleryPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { JournalPage } from './pages/JournalPage';
import { LibraryPage } from './pages/LibraryPage';
import { FindArtPage } from './pages/FindArtPage';
import { MePage } from './pages/MePage';
import { RecapPage } from './pages/RecapPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotFound } from './pages/PlacePage';
import { WatchPage } from './pages/WatchPage';
import { WatchingPage } from './pages/WatchingPage';
import { CharacterPage } from './pages/characters/CharacterPage';
import { CharactersPage } from './pages/characters/CharactersPage';
import { ShowPage } from './pages/show/ShowPage';
import { Layout } from './shell/Layout';
import { Search } from './shell/Search';
import { ToastProvider } from './ui/Toast';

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
      { path: '/favorites/:kind?', element: <FavoritesPage /> },
      { path: '/journal', element: <JournalPage /> },
      { path: '/me', element: <MePage /> },
      { path: '/me/recap/:year', element: <RecapPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/settings/find-art', element: <FindArtPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
