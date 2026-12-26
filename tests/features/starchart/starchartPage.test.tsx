/**
 * Starchart page (ADR-0075 §1, §5): opened from the list and from a mapping; choosing documents; finding a
 * control; its content and relationships; legend; what cannot be drawn; empty states.
 * Decision IDs: ADR-0001, ADR-0075, ADR-0052, ADR-0080. Covers TEST-STAR-05.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { MappingDetailPage } from '@/features/mappings/MappingDetailPage';
import { MappingsListPage } from '@/features/mappings/MappingsListPage';
import { useMappingsStore } from '@/features/mappings/store';
import { StarchartPage } from '@/features/starchart/StarchartPage';
import { readSelection, starchartPath } from '@/features/starchart/path';
import { CATALOG_UUID, catalogRecord, control, item, mappingRecord, uuidOf } from '../../data/mappingFixtures';
import { installFakeCanvas } from './fakeCanvas';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useMappingsStore.setState(useMappingsStore.getInitialState());
  installFakeCanvas();
});
afterEach(() => vi.restoreAllMocks());

const statement = { ...control('A.1', 1), parts: [{ name: 'statement', prose: 'Doors must be locked.' }], links: [{ rel: 'required', href: `#_${uuidOf(2)}` }] };
const MAPPING = '77777777-0000-4000-8000-0000000000aa';
async function seed() {
  await ArtifactRepository.forType('catalog').create(catalogRecord([statement, control('A.2', 2)]));
  await ArtifactRepository.forType('mappingCollection').create(mappingRecord([['5.1', 'subset-of', [item('A.1', 1), item('GONE', 77)]]]));
}
function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/mappings" element={<MappingsListPage />} />
        <Route path="/mappings/:uuid" element={<MappingDetailPage />} />
        <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
        <Route path="/starchart" element={<StarchartPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe('entry points', () => {
  it('the selected mappings of the list', async () => {
    await seed();
    const user = open('/mappings');
    await screen.findByTestId('mapping-item');
    expect(screen.queryByTestId('mapping-starchart-selected')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('mapping-select-item'));
    await user.click(screen.getByTestId('mapping-starchart-selected'));
    expect(await screen.findByTestId('starchart')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(`/starchart?mappings=${MAPPING}`);
  });

  it('one mapping, from its Mappings tab', async () => {
    await seed();
    const user = open(`/mappings/${MAPPING}?tab=mappings`);
    await user.click(await screen.findByTestId('mapping-starchart'));
    expect(await screen.findByTestId('starchart-canvas')).toHaveAccessibleName('Star chart: 3 controls, 2 relationships');
  });
});

describe('opened from one document (ADR-0080)', () => {
  it('shows all its controls and its own links at once, and leads back to where one came from, also after a change', async () => {
    await seed();
    const user = open(`/catalogs/${CATALOG_UUID}?tab=controls`);
    await user.click(await screen.findByTestId('artifact-more-toggle'));
    await user.click(screen.getByTestId('starchart-link'));
    expect(await screen.findByTestId('starchart-unrelated')).toHaveTextContent(/without/);
    expect(within(screen.getByTestId('starchart-unrelated')).getByRole('checkbox')).toBeChecked();
    expect(within(screen.getByTestId('starchart-kind-required')).getByRole('checkbox')).toBeChecked();
    await user.click(screen.getByRole('button', { name: /Documents/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Other standard' }));
    const back = screen.getByTestId('starchart-back');
    expect(back).toHaveAttribute('href', `/catalogs/${CATALOG_UUID}?tab=controls`);
  });

  it('a chart of mappings begins as before, and an address without a past leads to the mappings', async () => {
    await seed();
    open(starchartPath([MAPPING]));
    expect(within(await screen.findByTestId('starchart-unrelated')).getByRole('checkbox')).not.toBeChecked();
    expect(within(screen.getByTestId('starchart-kind-required')).getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByTestId('starchart-back')).toHaveAttribute('href', '/mappings');
  });
});

it('the address holds the selection', () => {
  const read = (path: string) => readSelection(new URLSearchParams(path.split('?')[1]));
  expect(read(starchartPath(['a', 'b']))).toEqual({ mappings: ['a', 'b'] });
  expect(read(starchartPath([], ['c']))).toEqual({ mappings: [], documents: ['c'] });
  expect(read(starchartPath(['a'], []))).toEqual({ mappings: ['a'], documents: [] });
});

describe('the chart', () => {
  it('shows a found control with its text and relationships, and leads on to a related one', async () => {
    await seed();
    const user = open(starchartPath([MAPPING]));
    await user.type(await screen.findByTestId('starchart-find'), 'a.1');
    await user.click(screen.getByTestId('starchart-found'));
    const details = screen.getByTestId('starchart-details');
    expect(details).toHaveTextContent('Title A.1');
    expect(details).toHaveTextContent('Doors must be locked.');
    expect(within(details).getByTestId('starchart-relations')).toHaveTextContent(/requires: A\.2.*subset of this control: 5\.1/);
    await user.click(within(details).getByRole('button', { name: '5.1' }));
    expect(screen.getByTestId('starchart-details')).toHaveTextContent('5.1');
    expect(screen.getByTestId('starchart-details')).toHaveTextContent('not in your workspace');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('starchart-details')).not.toBeInTheDocument();
  });

  it('shows the card for the star the keyboard points at, and says its name', async () => {
    await seed();
    const user = open(starchartPath([MAPPING]));
    (await screen.findByTestId('starchart-canvas')).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('starchart-card')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('starchart-details')).toBeInTheDocument();
    expect(screen.queryByTestId('starchart-card')).not.toBeInTheDocument();
    expect(screen.getByRole('status').textContent).not.toBe('');
  });

  it('mapping relationships are on at first, related and required off', async () => {
    await seed();
    const user = open(starchartPath([MAPPING]));
    const subset = within(await screen.findByTestId('starchart-kind-subset')).getByRole('checkbox');
    const required = within(screen.getByTestId('starchart-kind-required')).getByRole('checkbox');
    expect(subset).toBeChecked();
    expect(required).not.toBeChecked();
    expect(screen.queryByTestId('starchart-kind-related')).not.toBeInTheDocument(); // there is none
    await user.click(required);
    expect(required).toBeChecked();
  });

  it('leaves controls without a relationship out until asked for them', async () => {
    await seed();
    await ArtifactRepository.forType('catalog').update(CATALOG_UUID, catalogRecord([statement, control('A.2', 2), control('A.3', 3)]).artifact);
    const user = open(starchartPath([MAPPING]));
    const chart = await screen.findByTestId('starchart-canvas');
    expect(chart).toHaveAccessibleName(/3 controls/);
    await user.type(screen.getByTestId('starchart-find'), 'a.3');
    expect(screen.getByTestId('starchart-find-none')).toHaveTextContent('without a relationship are hidden');
    const unrelated = within(screen.getByTestId('starchart-unrelated')).getByRole('checkbox');
    expect(unrelated).not.toBeChecked();
    await user.click(unrelated);
    expect(screen.getByTestId('starchart-canvas')).toHaveAccessibleName(/4 controls/);
    expect(screen.getByTestId('starchart-found')).toHaveTextContent('A.3');
  });

  it.each(['transparent', 'black'] as const)('exports a PNG (%s)', async (background) => {
    await seed();
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['x'], { type: 'image/png' })));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = open(starchartPath([MAPPING]));
    await user.click(await screen.findByTestId('starchart-export-toggle'));
    await user.click(screen.getByTestId(`starchart-export-${background}`));
    await waitFor(() => expect(clicked).toHaveBeenCalled());
    expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toMatch(/^starchart-\d{4}-\d\d-\d\d\.png$/);
    expect(toBlob).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('starchart-export')).not.toBeInTheDocument();
  });

  it('says how many relationships it cannot draw', async () => {
    await seed();
    open(starchartPath([MAPPING]));
    expect(await screen.findByTestId('starchart-not-shown')).toHaveTextContent('1 relationship(s) of the mappings');
  });
});

describe('choosing documents', () => {
  it('filters the list, takes a catalog away and brings a mapping with its documents', async () => {
    await seed();
    const user = open('/starchart');
    expect(await screen.findByTestId('starchart-empty')).toHaveTextContent('Choose at least one');
    await user.click(screen.getByTestId('starchart-sources-toggle'));
    await user.type(screen.getByTestId('starchart-sources-search'), 'other');
    expect(screen.getAllByTestId('starchart-source')).toHaveLength(1);
    await user.click(within(screen.getByTestId('starchart-source')).getByRole('checkbox'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`mappings=${MAPPING}&docs=${CATALOG_UUID}`));
    await user.clear(screen.getByTestId('starchart-sources-search'));
    await user.click(within(screen.getAllByTestId('starchart-source')[0]!).getByRole('checkbox'));
    expect(await screen.findByTestId('starchart-empty')).toHaveTextContent('other document');
    await user.click(within(screen.getByTestId('starchart-unrelated')).getByRole('checkbox'));
    expect(screen.getByTestId('starchart-canvas')).toHaveAccessibleName('Star chart: 1 controls, 0 relationships');
    await user.click(screen.getByTestId('starchart-sources-toggle'));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('starchart-sources')).not.toBeInTheDocument();
  });

  it('an empty workspace says so', async () => {
    open('/starchart');
    expect(await screen.findByTestId('starchart-empty')).toHaveTextContent('no catalogs');
  });
});
