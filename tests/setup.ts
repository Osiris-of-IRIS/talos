// Vitest setup. Decision IDs: ADR-0001.
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { _setLocalesForTests } from '@/shared/locales';
import en from '@/locales/en.json';
import de from '@/locales/de.json';

// The app loads its texts before the first render (ADR-0074); tests render at once, in either language.
_setLocalesForTests({ en, de });

// jsdom has no ResizeObserver. A no-op stub is enough: nothing under test depends on a size.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// Unit tests never reach the network: code that fetches gets an immediate failure unless the test mocks it.
globalThis.fetch = async () => {
  throw new Error('No network in unit tests: mock fetch.');
};

globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
