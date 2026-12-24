/** A newer release of TALOS than the one this tab runs (ADR-0090), for the notice on the page. Decision IDs: ADR-0090. */
import { useSyncExternalStore } from 'react';

let version: string | null = null;
const listeners = new Set<() => void>();

export function setAvailableRelease(next: string | null): void {
  if (next === version) return;
  version = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useAvailableRelease = (): string | null => useSyncExternalStore(subscribe, () => version);
