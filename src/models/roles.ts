/**
 * The roles TALOS offers for "Responsible" (ADR-0099 §1): the ids OSCAL 1.2 names for the place first, plus a risk owner, which OSCAL
 * lacks. Any other role gets an id made from its title. Their names in the app: `role_<id>`. Pure. Decision IDs: ADR-0099.
 */
import { CREATOR_ROLE_ID } from './creator';
import type { Metadata, Role } from './oscalBase';

export const ASSET_OWNER = 'asset-owner';
export const SECURITY_OFFICER = 'information-system-security-officer';
export const ASSESSOR = 'assessor';

const SYSTEM = [
  'system-owner', 'authorizing-official', SECURITY_OFFICER, 'authorizing-official-poc', 'system-poc-management',
  'system-poc-technical', 'system-poc-other', 'privacy-poc',
];
const OPERATIONS = [ASSET_OWNER, 'asset-administrator', 'security-operations', 'network-operations', 'incident-response', 'help-desk', 'configuration-management'];
const COMPONENT = ['maintainer', 'provider'];
const RISK = ['risk-owner'];

const PLACES = {
  system: [...SYSTEM, ...RISK],
  requirement: [SECURITY_OFFICER, 'system-owner', ...OPERATIONS, ...RISK],
  component: [...OPERATIONS, ...COMPONENT],
  task: [...OPERATIONS, SECURITY_OFFICER, ...RISK, ASSESSOR],
  assessment: [ASSESSOR],
} as const;
export type RolePlace = keyof typeof PLACES;

export const rolesFor = (place: RolePlace): readonly string[] => PLACES[place];
/** Every role id TALOS has a name for. */
export const OSCAL_ROLES: readonly string[] = [...new Set([...Object.values(PLACES).flat()])];

const LETTERS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** An id for a role OSCAL does not know: a token that says what it is, and is not taken. */
export function newRoleId(title: string, taken: Iterable<string>): string {
  const slug = title
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => LETTERS[c]!)
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = !slug ? 'role' : /^[a-z]/.test(slug) ? slug : `role-${slug}`;
  const used = new Set(taken);
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** `metadata` with the role defined; one it already has keeps its title. */
export function withRole(metadata: Metadata, { id, title }: Pick<Role, 'id' | 'title'>): Metadata {
  return metadata.roles?.some((r) => r.id === id) ? metadata : { ...metadata, roles: [...(metadata.roles ?? []), { id, title }] };
}

export const roleTitleIn = (metadata: Metadata, id: string): string | undefined => metadata.roles?.find((r) => r.id === id)?.title || undefined;

/** Roles of a document that can be responsible for something: who wrote the document is another matter. */
export const documentRoles = (metadata: Metadata): Role[] => (metadata.roles ?? []).filter((r) => r.id !== CREATOR_ROLE_ID);
