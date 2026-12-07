import type { ReactNode } from 'react';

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

export function NotFound() {
  return (
    <PlacePage title="Nothing here" lede="This page doesn't exist. Pick a place from the tabs above." />
  );
}
