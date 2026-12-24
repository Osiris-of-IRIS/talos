/**
 * Finding the way back (ADR-0096 §3): the same link among several, a page that loads slowly, a link that is gone, and somebody who
 * goes on in the meantime. Decision IDs: ADR-0001, ADR-0096. Covers TEST-FOCUS-01.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { useKeepFocus } from '@/app/keepFocus';

let go: ReturnType<typeof useNavigate>;
let rows = true;
function List() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main>
      <h1>List</h1>
      {ready && rows && <Link to="/one">first</Link>}
      {ready && rows && <Link to="/one">second</Link>}
      <button data-testid="other" />
    </main>
  );
}
const Late = lazy(() => new Promise<{ default: () => React.JSX.Element }>((done) => setTimeout(() => done({ default: () => <main><h1>Late</h1></main> }), 200)));

function Shell() {
  go = useNavigate();
  useKeepFocus();
  return (
    <>
      <nav>
        <Link to="/one">menu</Link>
      </nav>
      <Suspense fallback={<main aria-busy="true" />}>
      <Routes>
        <Route path="/" element={<List />} />
        <Route path="/one" element={<main><h1>One</h1></main>} />
        <Route path="/late" element={<Late />} />
      </Routes>
      </Suspense>
    </>
  );
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function thereAndBack() {
  render(<MemoryRouter useTransitions={false}><Shell /></MemoryRouter>);
  await wait(300);
  const link = screen.getByText('second');
  act(() => link.focus());
  fireEvent.keyDown(link, { key: 'Enter' });
  fireEvent.click(link, { detail: 0 });
  await wait(0);
  expect(screen.getByRole('heading')).toHaveTextContent('One');
  expect(screen.getByRole('heading')).toHaveFocus();
}
const back = () => act(async () => void (await go(-1)));

beforeEach(() => {
  rows = true;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('waits for the link, and takes the same one, not the first or the one in the menu', async () => {
  await thereAndBack();
  await back();
  expect(document.body).toHaveFocus();
  await wait(300);
  expect(screen.getByText('second')).toHaveFocus();
});

it('goes to the heading when the link is gone', async () => {
  await thereAndBack();
  rows = false;
  await back();
  await wait(1000);
  expect(screen.getByRole('heading')).toHaveFocus();
});

it('stops when somebody does something meanwhile', async () => {
  await thereAndBack();
  await back();
  fireEvent.pointerDown(document.body);
  await wait(6000);
  expect(document.body).toHaveFocus();
});

it('leaves a page alone that puts the focus somewhere itself', async () => {
  await thereAndBack();
  rows = false;
  await back();
  act(() => screen.getByTestId('other').focus());
  await wait(1000);
  expect(screen.getByTestId('other')).toHaveFocus();
});

it('waits for a page whose code loads first: the page before is still there, hidden', async () => {
  render(<MemoryRouter useTransitions={false}><Shell /></MemoryRouter>);
  await wait(300);
  fireEvent.keyDown(document.body, { key: 'Enter' });
  await act(async () => void (await go('/late')));
  await wait(100);
  expect(document.body).toHaveFocus();
  await wait(150);
  await wait(10);
  expect(screen.getByRole('heading', { name: 'Late' })).toHaveFocus();
});
