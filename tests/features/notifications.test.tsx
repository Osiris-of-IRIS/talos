/**
 * Browser notifications (ADR-0090): off until the user agrees, a new release and overdue POA&M items, each told once.
 * Decision IDs: ADR-0001, ADR-0090, ADR-0041, ADR-0059. Covers TEST-NOTIFY-01.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { claimNotifications } from '@/data/notificationLog';
import { checkRelease, isNewerRelease } from '@/data/releaseCheck';
import { overdueItems } from '@/data/poamGeneration';
import { checkNow } from '@/features/notifications/watch';
import { NotificationSettings } from '@/features/notifications/NotificationSettings';
import { UpdateNotice } from '@/app/UpdateNotice';
import { setAvailableRelease } from '@/data/availableRelease';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { en } from '../resolvedTexts';

const t = (key: string, params: Record<string, unknown> = {}) => (en[key as keyof typeof en] ?? key).replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k]));
const shown: { title: string; options: NotificationOptions; onclick?: () => void }[] = [];
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(async () => FakeNotification.permission);
  constructor(title: string, options: NotificationOptions = {}) {
    if (options.tag === 'fails') throw new TypeError('Illegal constructor');
    shown.push(Object.assign(this, { title, options }));
  }
  close() {}
}

const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
function poam(items: { due?: string; status?: string }[]): PlanOfActionAndMilestones {
  return {
    uuid: id(900),
    metadata: { title: 'Plan', version: '1', oscalVersion: '1.2.3' },
    poamItems: items.map((_, i) => ({ uuid: id(i), title: `Secret weakness ${i}`, description: 'd', relatedRisks: [{ riskUuid: id(100 + i) }] })),
    risks: items.map((x, i) => ({ uuid: id(100 + i), title: 'r', description: 'd', statement: 's', status: x.status ?? 'open', ...(x.due ? { deadline: `${x.due}T23:59:59Z` } : {}) })),
  } as unknown as PlanOfActionAndMilestones;
}
const repo = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
const store = (p: PlanOfActionAndMilestones) => repo().create({ uuid: p.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: p });
const release = (version: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ version }))));
const ALL = { appUpdates: true, overdue: true };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  shown.length = 0;
  FakeNotification.permission = 'granted';
  vi.stubGlobal('Notification', FakeNotification);
  setAvailableRelease(null);
});
afterEach(() => vi.unstubAllGlobals());

describe('what is told', () => {
  it('counts an item with a passed deadline that is not closed', () => {
    const p = poam([{ due: '2026-01-01' }, { due: '2026-01-02' }, { due: '2026-01-01', status: 'closed' }, {}]);
    expect(overdueItems(p, '2026-01-02').map((o) => [o.key, o.due])).toEqual([[id(0), '2026-01-01']]);
  });

  it.each([['0.44.0', '0.43.9', true], ['0.10.0', '0.9.0', true], ['0.43.0', '0.43.0', false], ['0.42.0', '0.43.0', false], ['nonsense', '0.1.0', false]])('%s after %s: %s', (next, current, newer) =>
    expect(isNewerRelease(next, current)).toBe(newer));

  it('a release that cannot be read is none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
    expect(await checkRelease('0.1.0')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await checkRelease('0.1.0')).toBeNull();
  });
});

describe('once', () => {
  it('claims each key once, also from two tabs at the same time, and forgets what is over', async () => {
    const [a, b] = await Promise.all([claimNotifications('overdue', ['x', 'y']), claimNotifications('overdue', ['x', 'y'])]);
    expect([...a, ...b].sort()).toEqual(['x', 'y']);
    expect(await claimNotifications('overdue', ['y', 'z'])).toEqual(['z']);
    expect(await claimNotifications('overdue', ['x', 'y', 'z'])).toEqual(['x']);
    expect(await claimNotifications('release', ['x'])).toEqual(['x']);
  });

  it('one notification for all overdue items, none the second time, again after a new deadline has passed', async () => {
    release('0.0.1');
    await store(poam([{ due: '2026-01-01' }, { due: '2026-01-05' }]));
    await checkNow(ALL, t, '2026-02-01');
    await checkNow(ALL, t, '2026-02-02');
    expect(shown.map((n) => n.title)).toEqual(['2 POA&M item(s) are overdue']);
    // It may be on a locked screen: no word of what is weak.
    expect(JSON.stringify(shown[0]!.options)).not.toContain('Secret');

    await repo().update(id(900), poam([{ due: '2026-03-01' }, { due: '2026-01-05' }]));
    await checkNow(ALL, t, '2026-02-10');
    expect(shown).toHaveLength(1);
    await checkNow(ALL, t, '2026-03-02');
    expect(shown.map((n) => n.title)).toEqual(['2 POA&M item(s) are overdue', '1 POA&M item(s) are overdue']);
  });

  it('a new release once, and a notice on the page', async () => {
    release('99.0.0');
    await checkNow(ALL, t, '2026-02-01');
    await checkNow(ALL, t, '2026-02-01');
    expect(shown.map((n) => n.title)).toEqual(['TALOS 99.0.0 is available']);
    render(<UpdateNotice />);
    expect(screen.getByTestId('update-notice')).toHaveTextContent('99.0.0');
    expect(screen.getByTestId('update-reload')).toBeInTheDocument();
  });

  it('nothing without permission, and nothing is used up: it is told once permission is there', async () => {
    release('0.0.1');
    await store(poam([{ due: '2026-01-01' }]));
    FakeNotification.permission = 'denied';
    await checkNow(ALL, t, '2026-02-01');
    expect(shown).toEqual([]);
    FakeNotification.permission = 'granted';
    await checkNow(ALL, t, '2026-02-01');
    expect(shown).toHaveLength(1);
  });

  it('only what is switched on is looked at', async () => {
    release('99.0.0');
    await store(poam([{ due: '2026-01-01' }]));
    await checkNow({ appUpdates: false, overdue: false }, t, '2026-02-01');
    expect(shown).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('settings', () => {
  const change = vi.fn();
  const show = () => render(<NotificationSettings value={{ appUpdates: false, overdue: false }} onChange={change} />);
  beforeEach(() => change.mockClear());

  it('asks the browser when switched on, and shows what one looks like', async () => {
    show();
    await userEvent.click(screen.getByTestId('settings-notify-overdue'));
    await waitFor(() => expect(change).toHaveBeenCalledWith({ appUpdates: false, overdue: true }));
    expect(FakeNotification.requestPermission).toHaveBeenCalled();
    expect(shown).toHaveLength(1);
  });

  it('stays off and says why when the browser refuses', async () => {
    FakeNotification.permission = 'denied';
    show();
    await userEvent.click(screen.getByTestId('settings-notify-updates'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/browser/);
    expect(change).not.toHaveBeenCalled();
  });

  it('says so where a page cannot notify, as on Android', async () => {
    vi.stubGlobal('Notification', class extends FakeNotification { constructor() { super('x', { tag: 'fails' }); } });
    show();
    await userEvent.click(screen.getByTestId('settings-notify-updates'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot/);
    expect(change).not.toHaveBeenCalled();
  });

  it('cannot be switched on in a browser without notifications', () => {
    vi.stubGlobal('Notification', undefined);
    show();
    expect(screen.getByTestId('settings-notify-updates')).toBeDisabled();
  });
});
