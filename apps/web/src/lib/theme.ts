/**
 * The user's colour theme, kept in a cookie so the server renders the right one on first paint.
 * A plain module: server components cannot read values exported from 'use client' files.
 */
export const THEME_COOKIE = 'flux_theme';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Anything unknown (or no cookie) follows the device. */
export function parseTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? 'system';
}
