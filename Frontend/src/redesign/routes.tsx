import type { RouteObject } from 'react-router-dom';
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
      { path: '/characters', element: soon('Characters') },
      { path: '/character/:characterId/*', element: soon('Character') },
      { path: '/gallery/:showId?', element: soon('Gallery') },
      { path: '/favorites/*', element: soon('Favorites') },
      { path: '/notes', element: soon('Notes') },
      { path: '/kit', element: <KitPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
