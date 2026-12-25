// The roles one can choose, and their names: as the document calls them, then the list of people, then TALOS. Decision IDs: ADR-0099, ADR-0100.
import { useEffect } from 'react';
import { loadPeople, usePeople } from '@/data/peopleStore';
import type { Directory } from '@/models/people';
import type { Metadata } from '@/models/oscalBase';
import { OSCAL_ROLES, roleTitleIn } from '@/models/roles';
import { useI18n } from '@/shared/i18n';
import type { Translate } from '@/shared/messages';

export const roleName = (t: Translate, directory: Directory, id: string, metadata?: Metadata): string =>
  (metadata && roleTitleIn(metadata, id)) ?? directory.roles.find((r) => r.id === id)?.title ?? (OSCAL_ROLES.includes(id) ? t(`role_${id}`) : id);

/** The list of people, read once per page. */
export function useDirectory(): Directory {
  useEffect(() => void loadPeople(), []);
  return usePeople();
}

export function useRoleNames(metadata?: Metadata): { directory: Directory; nameOf: (id: string) => string } {
  const { t } = useI18n();
  const directory = useDirectory();
  return { directory, nameOf: (id) => roleName(t, directory, id, metadata) };
}
