/**
 * The architecture page (ADR-0091): the drawing of the example, choosing an asset, what depends on it, finding data, the three
 * views of the state, and editing relations. Decision IDs: ADR-0001, ADR-0091. Covers TEST-ARCH-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { ArchitecturePage } from '@/features/architecture/ArchitecturePage';
import { useAssetsStore } from '@/features/assets/store';

let address = '';
const Address = () => {
  address = useLocation().search;
  return null;
};
const open = (search = '') =>
  render(
    <MemoryRouter initialEntries={[`/architecture${search}`]}>
      <Address />
      <Routes>
        <Route path="*" element={<ArchitecturePage />} />
      </Routes>
    </MemoryRouter>,
  );
/** Every place an asset stands. */
const stands = (id: string) => screen.getAllByTestId('arch-asset').filter((e) => e.dataset.asset === id);
const lit = (state: string) => [...new Set(screen.getAllByTestId('arch-asset').filter((e) => e.dataset.state === state).map((e) => e.dataset.asset))].sort();

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({ assets: [], assetTypes: [] });
});
const example = async (search?: string) => {
  await useAssetsStore.getState().loadExample('merge');
  open(search);
  await screen.findByTestId('architecture-drawing');
};

it('without assets it says where they come from', async () => {
  open();
  expect(await screen.findByTestId('architecture-empty')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Assets' })).toHaveAttribute('href', '/assets');
});

describe('the example', () => {
  it('draws places with what is in them, and the state of each SSP', async () => {
    await example();
    const [beuel, offices, main] = screen.getAllByTestId('arch-site');
    expect([beuel, offices, main].map((s) => within(s!).getAllByRole('heading')[0]!.textContent)).toEqual(['Produktionsgebäude Beuel', 'Vertriebsbüros', 'Verwaltungsgebäude Bad Godesberg']);
    expect(within(main!).getAllByTestId('arch-asset').some((e) => e.dataset.asset === 'S001')).toBe(true);
    // Its SSP is implemented in part; a server without an SSP says so.
    expect(stands('S001')[0]!.closest('[data-testid=arch-tile]')).toHaveTextContent(/\d+ %/);
    expect(stands('S012')[0]).toHaveAccessibleName(/no SSP/);
  });

  it('an asset that is chosen shows its facts, lights what depends on it, and is in the address', async () => {
    await example();
    const user = userEvent.setup();
    await user.click(stands('S001')[0]!);
    expect(address).toBe('?asset=S001');
    const panel = within(screen.getByTestId('arch-panel'));
    expect(panel.getByRole('heading', { name: /Domänen-Controller/ })).toBeInTheDocument();
    expect(panel.getByRole('link', { name: /SSP/ })).toHaveAttribute('href', expect.stringMatching(/^\/ssps\/.+/));
    expect(lit('chosen')).toEqual(['S001']);
    expect(lit('dependent')).toEqual(['A010']);
    expect(panel.getByTestId('arch-dependents')).toHaveTextContent('1');
    // From one asset to the next.
    await user.click(panel.getByRole('button', { name: /Virtualisierungsserver/ }));
    expect(address).toBe('?asset=S007');
    expect(lit('dependent')).toEqual(expect.arrayContaining(['A012', 'A023', 'S001', 'S002']));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('arch-panel')).not.toBeInTheDocument();
    expect(address).toBe('');
  });

  it('draws the network at once, brightly for the chosen asset, and not when it is switched off', async () => {
    await example();
    const lines = () => screen.getByTestId('arch-lines').querySelectorAll('path');
    expect(lines().length).toBeGreaterThan(30);
    expect(screen.getByTestId('arch-lines').querySelectorAll('.arch-line--bright')).toHaveLength(0);
    await userEvent.click(stands('N001')[0]!);
    expect(screen.getByTestId('arch-lines').querySelectorAll('.arch-line--bright')).toHaveLength(2);
    await userEvent.click(screen.getByTestId('arch-network'));
    expect(screen.queryByTestId('arch-lines')).not.toBeInTheDocument();
  });

  it('finds assets by name and by the data they process', async () => {
    await example();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByTestId('arch-data'), 'Finanzdaten');
    expect(lit('found')).toEqual(expect.arrayContaining(['S006', 'A008', 'C001', 'L001']));
    expect(lit('found')).not.toContain('S001');
    await user.selectOptions(screen.getByTestId('arch-data'), '');
    await user.type(screen.getByTestId('arch-search'), 'wiki');
    expect(lit('found')).toEqual(['A022', 'S009']);
    expect(screen.getByTestId('arch-found')).toHaveTextContent('2');
  });

  it('shows implementation, assessments or open items', async () => {
    await example('?asset=S001');
    const user = userEvent.setup();
    expect(stands('S001')[0]).toHaveAccessibleName(/\d+ % implemented/);
    await user.click(screen.getByTestId('arch-view-assessment'));
    expect(stands('S001')[0]).toHaveAccessibleName(/\d+ % assessed/);
    await user.click(screen.getByTestId('arch-view-open'));
    expect(stands('S001')[0]).toHaveAccessibleName(/open/);
  });

  it('relations are changed in the panel and stored', async () => {
    await example('?asset=S012');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('arch-edit'));
    await user.selectOptions(screen.getByTestId('arch-edit-locatedIn'), 'R009');
    await user.selectOptions(screen.getByTestId('arch-edit-usedBy'), 'U001');
    await user.click(screen.getByTestId('arch-save'));
    await waitFor(async () => expect(await (await getDb()).get('assets', 'S012')).toMatchObject({ locatedIn: 'R009', usedBy: 'U001' }));
    await waitFor(() => expect(within(screen.getAllByTestId('arch-site')[0]!).getAllByTestId('arch-asset').some((e) => e.dataset.asset === 'S012')).toBe(true));
    expect(lit('dependent')).toContain('U001');
  });

  it('an asset in the address that does not exist is ignored', async () => {
    await example('?asset=nope');
    expect(screen.queryByTestId('arch-panel')).not.toBeInTheDocument();
  });
});
