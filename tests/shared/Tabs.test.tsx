/**
 * Generic accessible tabs with a deep-linkable `?tab=` parameter (ADR-0047 §2/§3).
 * The strip of tabs that is wider than the window keeps the open tab in view (ADR-0047 §9).
 * Decision IDs: ADR-0047, ADR-0012. Covers TEST-TABS-01.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Tabs, type TabItem } from '@/shared/Tabs';

function Counter() {
  const [n, setN] = useState(0);
  return (
    <button type="button" data-testid="counter" onClick={() => setN((x) => x + 1)}>
      {n}
    </button>
  );
}

const renderSpy = vi.fn();

function Heavy() {
  renderSpy();
  return <p>heavy content</p>;
}

const tabs: TabItem[] = [
  { id: 'metadata', label: 'Metadata', render: () => <Counter /> },
  { id: 'controls', label: 'Controls', count: 3, render: () => <Heavy /> },
  { id: 'back-matter', label: 'Back-Matter', count: 0, render: () => <p>no resources</p> },
];

function LocationProbe() {
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="search">{loc.search}</output>
      <button type="button" data-testid="go-back" onClick={() => navigate(-1)}>
        back
      </button>
    </>
  );
}

function renderTabs(initial = '/x', items: TabItem[] = tabs) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route
          path="/x"
          element={
            <>
              <Tabs tabs={items} ariaLabel="Artifact sections" accent="catalog" />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  renderSpy.mockClear();
  vi.restoreAllMocks();
});

describe('<Tabs>', () => {
  it('renders a labelled tablist with one tab per item, counts in the name, the first selected', () => {
    renderTabs();
    const list = screen.getByRole('tablist', { name: 'Artifact sections' });
    expect(list.closest('[data-accent]')).toHaveAttribute('data-accent', 'catalog');
    const all = screen.getAllByRole('tab');
    expect(all.map((t) => t.textContent)).toEqual(['Metadata', 'Controls (3)', 'Back-Matter (0)']);
    expect(all[0]).toHaveAttribute('aria-selected', 'true');
    expect(all[1]).toHaveAttribute('aria-selected', 'false');
    expect(all[0]).toHaveAttribute('tabindex', '0');
    expect(all[1]).toHaveAttribute('tabindex', '-1');
    const panel = screen.getByRole('tabpanel');
    expect(all[0]).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveAttribute('aria-labelledby', all[0]!.id);
    expect(screen.getByTestId('search')).toHaveTextContent('');
  });

  it('mounts a panel only when first opened', async () => {
    const user = userEvent.setup();
    renderTabs();
    expect(renderSpy).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: /Controls/ }));
    expect(screen.getByText('heavy content')).toBeVisible();
    expect(renderSpy).toHaveBeenCalled();
  });

  it('keeps a visited panel mounted (state survives) but hidden', async () => {
    const user = userEvent.setup();
    renderTabs();
    await user.click(screen.getByTestId('counter'));
    await user.click(screen.getByRole('tab', { name: /Controls/ }));
    expect(screen.getByTestId('counter')).not.toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Metadata' }));
    expect(screen.getByTestId('counter')).toHaveTextContent('1');
  });

  it('writes ?tab= for a non-default tab and removes it for the default', async () => {
    const user = userEvent.setup();
    renderTabs();
    await user.click(screen.getByTestId('tab-controls'));
    expect(screen.getByTestId('search')).toHaveTextContent('?tab=controls');
    await user.click(screen.getByTestId('tab-metadata'));
    expect(screen.getByTestId('search')).toHaveTextContent('');
  });

  it('opens the tab named in the URL (deep link) and the back button returns', async () => {
    const user = userEvent.setup();
    renderTabs('/x?tab=back-matter');
    expect(screen.getByRole('tab', { name: /Back-Matter/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('no resources')).toBeVisible();
    await user.click(screen.getByTestId('tab-controls'));
    await user.click(screen.getByTestId('go-back'));
    expect(screen.getByRole('tab', { name: /Back-Matter/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps other search parameters', async () => {
    const user = userEvent.setup();
    renderTabs('/x?asset=a1');
    await user.click(screen.getByTestId('tab-controls'));
    expect(screen.getByTestId('search').textContent).toContain('asset=a1');
    expect(screen.getByTestId('search').textContent).toContain('tab=controls');
  });

  it('falls back to the default tab for an unknown id and logs a warning with the decision id', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderTabs('/x?tab=nope');
    expect(screen.getByRole('tab', { name: 'Metadata' })).toHaveAttribute('aria-selected', 'true');
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).toContain('ADR-0047');
  });

  it('moves and activates with ArrowRight/ArrowLeft (wrapping), Home and End', async () => {
    const user = userEvent.setup();
    renderTabs();
    screen.getByTestId('tab-metadata').focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('tab-controls')).toHaveFocus();
    expect(screen.getByTestId('tab-controls')).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(screen.getByTestId('tab-back-matter')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('tab-metadata')).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('tab-back-matter')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByTestId('tab-metadata')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('a strip wider than the window (ADR-0047 §9)', () => {
  // jsdom has no layout: three tabs of 200 px in a strip of 300 px.
  const sizes: Record<string, (e: HTMLElement) => number> = {
    offsetLeft: (e) => (e.role === 'tab' ? [...e.parentElement!.children].indexOf(e) * 200 : 0),
    offsetWidth: (e) => (e.role === 'tab' ? 200 : 300),
    clientWidth: () => 300,
    scrollWidth: () => 600,
  };
  const original = Object.keys(sizes).map((name) => {
    const owner = name.startsWith('offset') ? HTMLElement.prototype : Element.prototype;
    return [owner, name, Object.getOwnPropertyDescriptor(owner, name)!] as const;
  });
  beforeEach(() => {
    for (const [owner, name] of original) Object.defineProperty(owner, name, { configurable: true, get(this: HTMLElement) { return sizes[name]!(this); } });
  });
  afterEach(() => {
    for (const [owner, name, descriptor] of original) Object.defineProperty(owner, name, descriptor);
  });

  it('shows the start, and that there is more at the end', () => {
    renderTabs();
    expect(screen.getByRole('tablist').scrollLeft).toBe(0);
    expect(screen.getByRole('tablist')).toHaveAttribute('data-more', 'end');
  });

  it('brings the tab of a link into view, in the middle where there is room', () => {
    renderTabs('/x?tab=controls');
    expect(screen.getByRole('tablist').scrollLeft).toBe(150);
    expect(screen.getByRole('tablist')).toHaveAttribute('data-more', 'start end');
  });

  it('follows the open tab, and the finger', async () => {
    renderTabs();
    await userEvent.click(screen.getByTestId('tab-back-matter'));
    const strip = screen.getByRole('tablist');
    expect(strip.scrollLeft).toBe(300);
    expect(strip).toHaveAttribute('data-more', 'start');
    strip.scrollLeft = 0;
    fireEvent.scroll(strip);
    expect(strip).toHaveAttribute('data-more', 'end');
  });
});
