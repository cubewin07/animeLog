import { useEffect, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { paths } from '../api/endpoints';
import { invalidate } from '../data/store';
import { LevelChip } from './LevelChip';
import { LivePill } from './LivePill';
import { PLACES, placeFor } from './nav';
import { useCaptureKeys } from './useCaptureKeys';
import './shell.css';

export function Layout({ search }: { search?: ReactNode }) {
  const { pathname } = useLocation();
  const current = placeFor(pathname);
  const capture = useCaptureKeys();

  // A session started from the extension or MCP shows up when you come back to the tab.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void invalidate(paths.currentSession());
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="hanko" aria-hidden="true">
            記
          </span>
          <span className="brand-name">AnimeLog</span>
          <span className="visually-hidden">, Watching</span>
        </Link>
        <nav className="tabs" aria-label="Main">
          {PLACES.map((place) => (
            <Link key={place.label} to={place.to} aria-current={current === place.label ? 'page' : undefined}>
              {place.label}
            </Link>
          ))}
        </nav>
        {search}
        <LevelChip />
        <LivePill />
      </header>
      <div id="main">
        <Outlet />
      </div>
      <footer className="footer">
        <span className="footer-links">
          <Link to="/me" className="dim">
            Me
          </Link>
          <Link to="/settings" className="dim">
            Settings
          </Link>
        </span>
      </footer>
      {capture.element}
    </>
  );
}
