import { Link, Navigate, useLocation } from 'react-router-dom';
import { redirectFor } from '../redirects';
import { usePageTitle } from '../ui/usePageTitle';

/** Unknown address: an old one is sent to its new place, anything else says so. */
export function NotFound() {
  const { pathname, search, hash } = useLocation();
  const to = redirectFor(pathname);
  usePageTitle(to ? null : 'Nothing here');
  if (to) return <Navigate to={`${to}${search}${hash}`} replace />;
  return (
    <main className="page">
      <h1>Nothing here</h1>
      <p className="dim">This page doesn’t exist, or what was on it has been deleted.</p>
      <div className="actions">
        <Link className="btn btn-primary" to="/">
          Go to Watching
        </Link>
        <Link className="btn" to="/library">
          Open the Library
        </Link>
      </div>
    </main>
  );
}
