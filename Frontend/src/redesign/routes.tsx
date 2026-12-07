import type { RouteObject } from 'react-router-dom';

function Placeholder() {
  return (
    <main className="page">
      <h1>AnimeLog</h1>
      <p className="dim">The new shell is being built here.</p>
    </main>
  );
}

export const routes: RouteObject[] = [{ path: '*', element: <Placeholder /> }];
