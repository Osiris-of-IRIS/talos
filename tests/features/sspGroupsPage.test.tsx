/**
 * Page of the SSP groups (T-512, ADR-0037; ADR-0106 §5): a closed tree with search, the form only on "Edit". Covers TEST-SGRP-01.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { getSspGroupIds, setSspGroupIds } from '@/data/sspGroupMembership';
import { createSspGroup, getAllSspGroups } from '@/data/sspGroupRepository';
import { createBlankSsp } from '@/features/ssps/blank';
import { SspGroupsPage } from '@/features/sspGroups/SspGroupsPage';
import type { SystemSecurityPlan } from '@/models/ssp';

const show = () => render(<MemoryRouter><SspGroupsPage /></MemoryRouter>);
const titles = () => screen.queryAllByTestId('ssp-group-row').map((r) => r.dataset.title);
const row = (title: string) => screen.getAllByTestId('ssp-group-row').find((r) => r.dataset.title === title)!;
/** In the row itself, not in the groups within it. */
const inRow = (title: string, testId: string) => within(row(title)).getAllByTestId(testId)[0]!;

async function addSsp(title: string, groups: string[]) {
  const ssp = createBlankSsp();
  ssp.metadata.title = title;
  setSspGroupIds(ssp, groups);
  await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
  return ssp.uuid;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('finding', () => {
  let ssp: string;
  beforeEach(async () => {
    await createSspGroup({ uuid: 'it', title: 'IT systems' });
    await createSspGroup({ uuid: 'server', title: 'Servers', parentGroupUuid: 'it' });
    await createSspGroup({ uuid: 'rooms', title: 'Rooms' });
    ssp = await addSsp('Domain Controller', ['it', 'server']);
  });

  it('is closed at first, says how many SSPs there are, and opens to groups and SSPs', async () => {
    const user = userEvent.setup();
    show();
    await screen.findAllByTestId('ssp-group-row');
    expect(titles()).toEqual(['IT systems', 'Rooms']);
    expect(screen.queryByTestId('ssp-group-title')).not.toBeInTheDocument();
    await waitFor(() => expect(inRow('IT systems', 'ssp-group-count')).toHaveTextContent('1 group · 1 SSP'));
    const toggle = inRow('IT systems', 'ssp-group-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(titles()).toEqual(['IT systems', 'Servers', 'Rooms']);
    expect(screen.queryByTestId('ssp-group-ssp')).not.toBeInTheDocument();
    await user.click(inRow('Servers', 'ssp-group-toggle'));
    expect(screen.getByRole('link', { name: 'Domain Controller' })).toHaveAttribute('href', `/ssps/${ssp}`);
    // Nothing is in it, so there is nothing to open.
    expect(within(row('Rooms')).queryByTestId('ssp-group-toggle')).not.toBeInTheDocument();
  });

  it('opens and closes all', async () => {
    const user = userEvent.setup();
    show();
    await waitFor(() => expect(inRow('IT systems', 'ssp-group-count')).toHaveTextContent('1 SSP'));
    await user.click(screen.getByTestId('ssp-groups-open-all'));
    expect(titles()).toHaveLength(3);
    expect(screen.getByTestId('ssp-group-ssp')).toBeVisible();
    await user.click(screen.getByTestId('ssp-groups-close-all'));
    expect(titles()).toEqual(['IT systems', 'Rooms']);
  });

  it('a search opens the way to a hit, which can be closed again; the filter shows groups without SSPs', async () => {
    const user = userEvent.setup();
    show();
    await waitFor(() => expect(inRow('IT systems', 'ssp-group-count')).toHaveTextContent('1 SSP'));
    await user.type(screen.getByTestId('ssp-groups-search'), 'domain');
    expect(titles()).toEqual(['IT systems', 'Servers']);
    expect(screen.getByTestId('ssp-group-ssp')).toHaveTextContent('Domain Controller');
    await user.click(inRow('IT systems', 'ssp-group-toggle'));
    expect(titles()).toEqual(['IT systems']);
    await user.clear(screen.getByTestId('ssp-groups-search'));
    expect(titles()).toEqual(['IT systems', 'Rooms']);
    await user.click(screen.getByTestId('ssp-groups-without'));
    expect(titles()).toEqual(['Rooms']);
    await user.type(screen.getByTestId('ssp-groups-search'), 'servers');
    expect(screen.getByTestId('ssp-groups-no-match')).toBeVisible();
  });
});

describe('changing', () => {
  it('shows the empty state, then adds a group', async () => {
    const user = userEvent.setup();
    show();
    expect(await screen.findByTestId('ssp-groups-empty')).toBeInTheDocument();
    await user.click(screen.getByTestId('ssp-groups-new'));
    await user.type(screen.getByTestId('ssp-group-new-title'), 'Berlin Site');
    await user.click(screen.getByTestId('ssp-group-add'));
    await waitFor(() => expect(titles()).toEqual(['Berlin Site']));
  });

  it('a new group within another is shown at once', async () => {
    const user = userEvent.setup();
    await createSspGroup({ uuid: 'root', title: 'Root' });
    show();
    await screen.findByTestId('ssp-group-row');
    await user.click(screen.getByTestId('ssp-groups-new'));
    await user.type(screen.getByTestId('ssp-group-new-title'), 'Within');
    await user.selectOptions(screen.getByTestId('ssp-group-new-parent'), 'root');
    await user.click(screen.getByTestId('ssp-group-add'));
    await waitFor(() => expect(titles()).toEqual(['Root', 'Within']));
  });

  it('renames a group on blur', async () => {
    const user = userEvent.setup();
    await createSspGroup({ uuid: 'g1', title: 'Original' });
    show();
    await user.click(await screen.findByTestId('ssp-group-edit'));
    const input = screen.getByTestId('ssp-group-title');
    await user.clear(input);
    await user.type(input, 'Renamed');
    await user.tab();
    await waitFor(() => expect(titles()).toEqual(['Renamed']));
    expect((await getAllSspGroups())[0]!.title).toBe('Renamed');
  });

  it('a group cannot move into itself or a group within it; one that moves stays visible', async () => {
    const user = userEvent.setup();
    await createSspGroup({ uuid: 'root', title: 'Root' });
    await createSspGroup({ uuid: 'child', title: 'Child', parentGroupUuid: 'root' });
    await createSspGroup({ uuid: 'other', title: 'Other' });
    show();
    await screen.findAllByTestId('ssp-group-row');
    await user.click(inRow('Root', 'ssp-group-edit'));
    const parent = screen.getByTestId('ssp-group-parent');
    expect([...parent.querySelectorAll('option')].slice(1).map((o) => o.textContent)).toEqual(['Other']);
    await user.selectOptions(parent, 'other');
    await waitFor(() => expect(titles()).toEqual(['Other', 'Root']));
  });

  it('deleting a group moves the groups in it up', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('confirm', () => true);
    await createSspGroup({ uuid: 'root', title: 'Root' });
    await createSspGroup({ uuid: 'mid', title: 'Mid', parentGroupUuid: 'root' });
    await createSspGroup({ uuid: 'leaf', title: 'Leaf', parentGroupUuid: 'mid' });
    show();
    await screen.findAllByTestId('ssp-group-row');
    await user.click(screen.getByTestId('ssp-groups-open-all'));
    await user.click(screen.getByRole('button', { name: 'Delete group "Mid"' }));
    await waitFor(() => expect(titles()).toEqual(['Root', 'Leaf']));
    vi.unstubAllGlobals();
  });
});

describe('who belongs to a group (ADR-0037 §3a)', () => {
  const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const groupsOf = async (uuid: string) => getSspGroupIds((await repo().get(uuid))!.artifact);
  const box = (name: string) => within(screen.getByTestId('ssp-group-members')).getByRole('checkbox', { name });
  let web: string;
  let mail: string;
  let file: string;
  beforeEach(async () => {
    await createSspGroup({ uuid: 'server', title: 'Servers' });
    await createSspGroup({ uuid: 'berlin', title: 'Berlin' });
    web = await addSsp('Web', ['server', 'berlin']);
    mail = await addSsp('Mail', []);
    file = await addSsp('File', ['berlin']);
  });
  const edit = async () => {
    const user = userEvent.setup();
    show();
    await waitFor(() => expect(inRow('Servers', 'ssp-group-count')).toHaveTextContent('1 SSP'));
    await user.click(inRow('Servers', 'ssp-group-edit'));
    return user;
  };

  it('writes only the SSPs that change, and leaves their other groups alone', async () => {
    const untouched = (await repo().get(file))!.updatedAt;
    const user = await edit();
    expect(box('Web')).toBeChecked();
    expect(screen.getByTestId('ssp-group-members-save')).toBeDisabled();
    await user.click(box('Web'));
    await user.click(box('Mail'));
    expect(screen.getByTestId('ssp-group-members-change')).toHaveTextContent('2 SSPs');
    await user.click(screen.getByTestId('ssp-group-members-save'));
    await waitFor(async () => expect(await groupsOf(mail)).toEqual(['server']));
    expect(await groupsOf(web)).toEqual(['berlin']);
    expect((await repo().get(file))!.updatedAt).toBe(untouched);
    await waitFor(() => expect(screen.getByTestId('ssp-group-members-save')).toBeDisabled());
  });

  it('a search hides, but does not forget what was chosen; choosing back leaves nothing to save', async () => {
    const user = await edit();
    await user.click(box('Mail'));
    await user.type(screen.getByTestId('ssp-group-members-search'), 'file');
    expect(within(screen.getByTestId('ssp-group-members')).getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByTestId('ssp-group-members-change')).toHaveTextContent('1 SSP');
    await user.clear(screen.getByTestId('ssp-group-members-search'));
    expect(box('Mail')).toBeChecked();
    await user.click(box('Mail'));
    expect(screen.getByTestId('ssp-group-members-save')).toBeDisabled();
  });

  it('works on the SSP as stored now: what changed meanwhile stays', async () => {
    const user = await edit();
    await user.click(box('Mail'));
    const stored = structuredClone((await repo().get(mail))!.artifact);
    stored.metadata.title = 'Mail, renamed elsewhere';
    setSspGroupIds(stored, ['berlin']);
    await repo().update(mail, stored);
    await user.click(screen.getByTestId('ssp-group-members-save'));
    await waitFor(async () => expect(await groupsOf(mail)).toEqual(['berlin', 'server']));
    expect((await repo().get(mail))!.artifact.metadata.title).toBe('Mail, renamed elsewhere');
  });
});
