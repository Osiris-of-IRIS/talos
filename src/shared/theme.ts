/**
 * Explicit light/dark theme (ADR-0010, ADR-0020). The choice is a user setting (ADR-0041 — it used
 * to live in localStorage `talos.theme`, migrated once on load). `data-theme` is set on <html>;
 * never `@media (prefers-color-scheme)` — that query is read at most once, in JS, for the
 * first-visit default (src/data/userSettingsStore.ts).
 * Decision IDs: ADR-0020, ADR-0041.
 */
import { useCallback, useEffect } from 'react';
import { updateUserSettings } from '@/data/userSettingsStore';
import type { SettingsTheme } from '@/models/userSettings';
import { useUserSettings } from './useUserSettings';

export type Theme = SettingsTheme;

export function applyThemeToDocument(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
}

export function useTheme(): { theme: Theme; setTheme: (theme: Theme) => void; toggleTheme: () => void } {
  const { theme } = useUserSettings();
  const setTheme = useCallback((next: Theme) => void updateUserSettings({ theme: next }), []);
  const toggleTheme = useCallback(
    () => void updateUserSettings((s) => ({ ...s, theme: s.theme === 'light' ? 'dark' : 'light' })),
    [],
  );
  return { theme, setTheme, toggleTheme };
}

/** Mounted once in the app shell: keeps `data-theme` in sync with the setting. */
export function useApplyTheme(): void {
  const { theme } = useUserSettings();
  useEffect(() => applyThemeToDocument(theme), [theme]);
}
