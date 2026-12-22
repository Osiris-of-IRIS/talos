/**
 * Two tabs, two releases (ADR-0004, amended 2026-12-22): IndexedDB upgrades the database only when no tab
 * holds the older one. Says where this tab stands, so the user is told instead of waiting without a reason.
 * Decision IDs: ADR-0004.
 */
import { useSyncExternalStore } from 'react';

/** `waiting`: an older tab holds the database. `outdated`: a newer release needs it, or already changed it. */
export type DatabaseUpdate = 'none' | 'waiting' | 'outdated';

let state: DatabaseUpdate = 'none';
const listeners = new Set<() => void>();

export const getDatabaseUpdate = (): DatabaseUpdate => state;

export function setDatabaseUpdate(next: DatabaseUpdate): void {
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useDatabaseUpdate = (): DatabaseUpdate => useSyncExternalStore(subscribe, getDatabaseUpdate);
