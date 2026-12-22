import type { CharacterRef } from '../api/types';

/** 725 -> "12:05", 3723 -> "1:02:03". Null stays empty. */
export function formatTimestamp(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return '';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

/** "Frieren · Ep 14", or just the show. */
export function whereFrom(seriesTitle: string, episode: number | null | undefined): string {
  return episode ? `${seriesTitle} · Ep ${episode}` : seriesTitle;
}

/** "Okabe", "Okabe & Kurisu", "Okabe, Kurisu and 2 more". */
export function whoOf(characters: Pick<CharacterRef, 'name'>[]): string {
  const names = characters.map((c) => c.name);
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}
