import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { redirectFor } from '../redirects';

/** A page frame: one h1, an optional line under it, then the content. */
export function PlacePage({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <main className="page">
      <h1>{title}</h1>
      {lede && <p className="dim">{lede}</p>}
      {children}
    </main>
  );
}

/** Unknown address: an old one is sent to its new place, anything else says so. */
export function NotFound() {
  const { pathname, search, hash } = useLocation();
  const to = redirectFor(pathname);
  if (to) return <Navigate to={`${to}${search}${hash}`} replace />;
  return <PlacePage title="Nothing here" lede="This page doesn't exist. Pick a place from the tabs above." />;
}
