import type { RouteObject } from 'react-router-dom';
import { NotFound, PlacePage } from './pages/PlacePage';
import { Layout } from './shell/Layout';
import { Search } from './shell/Search';

const soon = (title: string) => <PlacePage title={title} lede="This page is built in Stage 5." />;

export const routes: RouteObject[] = [
  {
    element: <Layout search={<Search />} />,
    children: [
      { path: '/', element: soon('Watching') },
      { path: '/watch/:sessionId', element: soon('Watching') },
      { path: '/library', element: soon('Library') },
      { path: '/show/:showId/*', element: soon('Show') },
      { path: '/characters', element: soon('Characters') },
      { path: '/character/:characterId/*', element: soon('Character') },
      { path: '/gallery/:showId?', element: soon('Gallery') },
      { path: '/favorites/*', element: soon('Favorites') },
      { path: '/notes', element: soon('Notes') },
      { path: '*', element: <NotFound /> },
    ],
  },
];
