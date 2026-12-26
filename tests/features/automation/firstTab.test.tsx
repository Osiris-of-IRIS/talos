/**
 * Which tab the automation opens on (ADR-0106 §7). Decision IDs: ADR-0001, ADR-0092, ADR-0106. Covers TEST-AUTO-07.
 */
import { beforeEach, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { AutomationSettings } from '@/features/automation/AutomationSettings';
import { addProposals, refreshAutomation, rememberCompanion, useAutomation, type Proposal } from '@/features/automation/store';

const show = (at = '/settings?tab=automation') => render(<MemoryRouter initialEntries={[at]}><AutomationSettings /></MemoryRouter>);
const open = async () => (await screen.findByRole('tab', { selected: true })).dataset.testid;
const proposal = (state: Proposal['state']): Proposal => ({ kind: 'document', id: state, run: 'r', created: '2026-12-25T10:00:00Z', source: 'Ada', reason: '', document: { uuid: 'd', title: 'D' }, state, type: 'assessmentPlan', title: 'Plan', size: 1 });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAutomation.setState({ ...useAutomation.getInitialState() });
});

it('opens "Connect" while nothing was connected, and stays there when it is', async () => {
  show();
  expect(await open()).toBe('tab-connect');
  await act(() => rememberCompanion('1.2.0'));
  expect(await open()).toBe('tab-connect');
});

it('opens the proposals once a companion was connected, also when that is read late', async () => {
  await rememberCompanion('1.2.0');
  useAutomation.setState({ ...useAutomation.getInitialState() });
  show();
  expect(await open()).toBe('tab-proposals');
});

it('opens the proposals when one waits without a companion, not for decided ones', async () => {
  await addProposals([proposal('rejected')]);
  const first = show();
  expect(await open()).toBe('tab-connect');
  first.unmount();
  await addProposals([proposal('open')]);
  await refreshAutomation();
  show();
  expect(await open()).toBe('tab-proposals');
});

it('an address that names a tab decides', async () => {
  show('/settings?tab=automation&section=proposals');
  expect(await open()).toBe('tab-proposals');
});
