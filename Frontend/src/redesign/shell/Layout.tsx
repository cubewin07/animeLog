import { useEffect, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { paths } from '../api/endpoints';
import { invalidate } from '../data/store';
import { LivePill } from './LivePill';
import { PLACES, placeFor } from './nav';
import { ThemeSwitch } from './ThemeSwitch';
import './shell.css';

export function Layout({ search }: { search?: ReactNode }) {
  const { pathname } = useLocation();
  const current = placeFor(pathname);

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
        <Link className="brand" to="/" aria-label="AnimeLog, Watching">
          <span className="hanko" aria-hidden="true">
            記
          </span>
          <span className="brand-name">AnimeLog</span>
        </Link>
        <nav className="tabs" aria-label="Main">
          {PLACES.map((place) => (
            <Link key={place.label} to={place.to} aria-current={current === place.label ? 'page' : undefined}>
              {place.label}
            </Link>
          ))}
        </nav>
        {search}
        <LivePill />
      </header>
      <div id="main">
        <Outlet />
      </div>
      <footer className="footer">
        <ThemeSwitch />
        <span className="footer-links">
          <Link to="/kit" className="dim">
            Components
          </Link>
          <a href="/" className="dim">
            Open the current app
          </a>
        </span>
      </footer>
    </>
  );
}
