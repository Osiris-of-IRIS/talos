/**
 * The people of an institution and the roles they have (ADR-0100): one list for all documents. A document only names the people it
 * needs; everywhere else a role is enough, and this list says who has it. Pure. Decision IDs: ADR-0100, ADR-0099.
 */
import { UserError } from './appMessage';
import type { Party } from './oscalBase';

export interface Person {
  /** The uuid of the party in every document. */
  uuid: string;
  name: string;
  email?: string;
  roleIds: string[];
}
/** `roles`: those that are not OSCAL's own. */
export interface Directory {
  roles: { id: string; title: string }[];
  people: Person[];
}
export const NO_PEOPLE: Directory = { roles: [], people: [] };

/** What OSCAL accepts as an address. */
export const EMAIL = /^\S+@\S+$/;
export const isEmail = (text: string): boolean => EMAIL.test(text.trim());

const same = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();

/** By uuid or e-mail address, else by name if only one has it. */
export function findPerson({ people }: Directory, reference: string): Person | undefined {
  if (!reference.trim()) return undefined;
  const byId = people.find((p) => p.uuid === reference || same(p.email, reference));
  const named = people.filter((p) => same(p.name, reference));
  return byId ?? (named.length === 1 ? named[0] : undefined);
}

export const personToParty = ({ uuid, name, email }: Person): Party => ({ uuid, type: 'person', name, ...(email ? { emailAddresses: [email] } : {}) });

export const withPerson = (directory: Directory, person: Person): Directory => ({
  ...directory,
  people: directory.people.some((p) => p.uuid === person.uuid) ? directory.people.map((p) => (p.uuid === person.uuid ? person : p)) : [...directory.people, person],
});
export const withoutPerson = (directory: Directory, uuid: string): Directory => ({ ...directory, people: directory.people.filter((p) => p.uuid !== uuid) });

/** `directory` with what `other` has and it lacks; what is there stays. */
export function mergeDirectories(directory: Directory, other: Directory): Directory {
  const roles = other.roles.filter((r) => !directory.roles.some((x) => x.id === r.id));
  const people = other.people.filter((p) => !directory.people.some((x) => x.uuid === p.uuid));
  return { roles: [...directory.roles, ...roles], people: [...directory.people, ...people] };
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isRole = (r: Partial<Directory['roles'][number]> | null) => isText(r?.id) && isText(r.title);
const isPerson = (p: Partial<Person> | null) =>
  isText(p?.uuid) && isText(p.name) && (p.email === undefined || (isText(p.email) && isEmail(p.email))) && Array.isArray(p.roleIds) && p.roleIds.every(isText);

/** Reads what TALOS wrote; only the known fields. @throws UserError */
export function parseDirectory(text: string): Directory {
  const refuse = () => new UserError('people-file-invalid', {}, 'Not a list of people.');
  let json: Partial<Directory> | null;
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    throw refuse();
  }
  const { roles = [], people } = json ?? {};
  if (!Array.isArray(people) || !Array.isArray(roles) || !people.every(isPerson) || !roles.every(isRole)) throw refuse();
  return {
    roles: roles.map(({ id, title }) => ({ id, title })),
    people: people.map(({ uuid, name, email, roleIds }) => ({ uuid, name, ...(email ? { email } : {}), roleIds })),
  };
}
