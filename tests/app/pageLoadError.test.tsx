/**
 * A page that is loaded on demand and cannot be fetched (offline, or removed by a new release) shows a
 * message with a reload button instead of a blank app; other errors are not swallowed (ADR-0074 §3).
 * Decision IDs: ADR-0001, ADR-0074. Covers TEST-SIZE-02.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { Suspense, lazy } from 'react';
import { render, screen } from '@testing-library/react';
import { PageLoadBoundary } from '@/app/PageLoadBoundary';

afterEach(() => vi.restoreAllMocks());

function open(error: Error) {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Page = lazy(() => Promise.reject(error));
  return render(<PageLoadBoundary><Suspense fallback={null}><Page /></Suspense></PageLoadBoundary>);
}

it.each([
  'Failed to fetch dynamically imported module: https://x/talos/assets/SspListPage-1.js', // Chromium
  'error loading dynamically imported module: https://x/a.js', // Firefox
  'Importing a module script failed.', // Safari
  'Unable to preload CSS for /talos/assets/x.css', // Vite
])('%s', async (message) => {
  open(new TypeError(message));
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  expect(screen.getByTestId('page-load-reload')).toBeEnabled();
});

it('rethrows a programming error', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('bug');
  };
  expect(() => render(<PageLoadBoundary><Broken /></PageLoadBoundary>)).toThrow('bug');
});
