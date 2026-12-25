// From a typed name to the person of the workspace. Decision IDs: ADR-0100, ADR-0103.
import { usePeople } from '@/data/peopleStore';
import type { Party } from '@/models/oscalBase';
import { findPerson, personToParty } from '@/models/people';

/** The person of the workspace by that name, else a new one. */
export function usePartyOf(): (name: string) => Party {
  const directory = usePeople();
  return (name) => {
    const known = findPerson(directory, name);
    return known ? personToParty(known) : { uuid: globalThis.crypto.randomUUID(), type: 'person', name: name.trim() };
  };
}

/** The only person who has the role, else ''. */
export function useOnlyPersonWith(role: string): string {
  const having = usePeople().people.filter((p) => p.roleIds.includes(role));
  return having.length === 1 ? having[0]!.name : '';
}
