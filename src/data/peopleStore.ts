/**
 * The people of the workspace and their roles (ADR-0100 §1): a row of its own in the `settings` store, neither in the settings file nor
 * readable for programs (ADR-0092). Every change is one transaction. Decision IDs: ADR-0100, ADR-0004, ADR-0092.
 */
import { create } from 'zustand';
import { mergeDirectories, NO_PEOPLE, type Directory } from '@/models/people';
import { getDb } from './db';

export const usePeople = create<Directory>(() => NO_PEOPLE);

type Row = Partial<Directory> | undefined;
const directoryOf = (row: Row): Directory => ({ roles: row?.roles ?? [], people: row?.people ?? [] });

/** Reads it, and shows it to the pages that use it. */
export async function loadPeople(): Promise<Directory> {
  const directory = directoryOf((await (await getDb()).get('settings', 'people')) as Row);
  usePeople.setState(directory);
  return directory;
}

export async function changePeople(change: (directory: Directory) => Directory): Promise<Directory> {
  const tx = (await getDb()).transaction('settings', 'readwrite');
  const next = change(directoryOf((await tx.store.get('people')) as Row));
  await Promise.all([tx.store.put({ key: 'people', ...next }), tx.done]);
  usePeople.setState(next);
  return next;
}

export const savePeople = (directory: Directory) => changePeople(() => directory);
/** Adds who is missing; nobody is changed. */
export const addPeople = (directory: Directory) => changePeople((current) => mergeDirectories(current, directory));
