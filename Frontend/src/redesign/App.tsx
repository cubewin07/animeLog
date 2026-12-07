import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { BASE_PATH } from './basePath';
import { routes } from './routes';

const router = createBrowserRouter(routes, { basename: BASE_PATH });

export function App() {
  return <RouterProvider router={router} />;
}
