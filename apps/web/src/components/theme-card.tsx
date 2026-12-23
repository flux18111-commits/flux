'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { THEME_COOKIE, THEMES, type Theme } from '@/lib/theme';

const LABELS: Record<Theme, string> = {
  system: 'System (match this device)',
  light: 'Light',
  dark: 'Dark',
};

/** Account setting: applies at once and is remembered in this browser. */
export function ThemeCard({ initialTheme }: { initialTheme: Theme }) {
  const router = useRouter();
  const [theme, setTheme] = useState(initialTheme);

  function choose(next: Theme) {
    setTheme(next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    router.refresh();
  }

  return (
    <section className="card">
      <h2 className="card-title">Appearance</h2>
      <fieldset className="check-group">
        <legend>Theme</legend>
        {THEMES.map((value) => (
          <label key={value} className="check">
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => choose(value)}
            />
            {LABELS[value]}
          </label>
        ))}
      </fieldset>
    </section>
  );
}
