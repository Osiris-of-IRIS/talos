/**
 * React access to the user settings (ADR-0041). Subscribes to the settings store, so a change made
 * anywhere (settings page, topbar language/theme controls, a settings-file upload) re-renders every
 * consumer at once — no reload. Triggers the one-time load on first use.
 * Decision IDs: ADR-0041.
 */
import { useEffect, useSyncExternalStore } from 'react';
import {
  getUserSettingsSnapshot,
  loadUserSettings,
  subscribeUserSettings,
  type UserSettingsSnapshot,
} from '@/data/userSettingsStore';
import type { UserSettings } from '@/models/userSettings';

/** `{ settings, loaded }`; pass `load: false` to only observe (e.g. a test pinning the language). */
export function useUserSettingsState({ load = true }: { load?: boolean } = {}): UserSettingsSnapshot {
  const snapshot = useSyncExternalStore(subscribeUserSettings, getUserSettingsSnapshot, getUserSettingsSnapshot);
  useEffect(() => {
    if (load) void loadUserSettings();
  }, [load]);
  return snapshot;
}

export function useUserSettings(): UserSettings {
  return useUserSettingsState().settings;
}
