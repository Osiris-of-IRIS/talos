/**
 * App update while another tab is open (ADR-0004, amended 2026-12-22): a tab that waits for an older one
 * says so and goes on by itself; an older tab learns that it is outdated and can still save.
 * Decision IDs: ADR-0001, ADR-0004. Covers TEST-DBUPDATE-01.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { deleteDB, openDB } from 'idb';
import { DB_NAME, DB_VERSION, getDb, _resetDbForTests } from '@/data/db';
import { getDatabaseUpdate, setDatabaseUpdate } from '@/data/databaseUpdate';
import { UpdateNotice } from '@/app/UpdateNotice';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const oldTab = () => openDB(DB_NAME, DB_VERSION - 1, { upgrade: (db) => void db.createObjectStore('catalogs', { keyPath: 'uuid' }) });

it('waits for an older tab, says so, and goes on when that tab is closed', async () => {
  const old = await oldTab();
  const opening = getDb();
  await vi.waitFor(() => expect(getDatabaseUpdate()).toBe('waiting'));
  old.close();
  expect((await opening).version).toBe(DB_VERSION);
  expect(getDatabaseUpdate()).toBe('none');
});

it('an older tab learns of the update and can still save', async () => {
  const db = await getDb();
  const newer = openDB(DB_NAME, DB_VERSION + 1);
  await vi.waitFor(() => expect(getDatabaseUpdate()).toBe('outdated'));
  await db.put('settings', { key: 'app', kept: true });
  db.close();
  expect(await (await newer).get('settings', 'app')).toMatchObject({ kept: true });
});

it('a tab started from an old copy of the app is outdated too, and tries again later', async () => {
  (await openDB(DB_NAME, DB_VERSION + 1)).close();
  await expect(getDb()).rejects.toThrow();
  expect(getDatabaseUpdate()).toBe('outdated');
  await deleteDB(DB_NAME);
  expect((await getDb()).version).toBe(DB_VERSION);
});

it('deleting the database is not an update', async () => {
  const db = await getDb();
  const deleting = deleteDB(DB_NAME);
  await new Promise((r) => setTimeout(r, 20));
  expect(getDatabaseUpdate()).toBe('none');
  db.close();
  await deleting;
});

describe('the notice', () => {
  it('shows nothing, then what to do in this tab, live', () => {
    render(createElement(UpdateNotice));
    expect(screen.queryByTestId('update-notice')).not.toBeInTheDocument();
    act(() => setDatabaseUpdate('waiting'));
    expect(screen.getByTestId('update-notice')).toHaveTextContent(/App update available.*another tab/);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    act(() => setDatabaseUpdate('outdated'));
    expect(screen.getByTestId('update-notice')).toHaveTextContent(/App update available.*Save your changes/);
    expect(screen.getByRole('button', { name: /Reload/ })).toBeInTheDocument();
  });
});
