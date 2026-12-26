// What there is to assign for the chosen baseline, starting with what earlier runs assigned (ADR-0099 §2), and suggestions (ADR-0107). Decision IDs: ADR-0099, ADR-0107, ADR-0111.
import { useEffect, useMemo, useState } from 'react';
import { findSourceEntryByUuid, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { changePeople } from '@/data/peopleStore';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import type { Catalog } from '@/models/catalog';
import { activeControlEntries } from '@/models/controlDiff';
import { practiceTitles, responsibilityRows, type PeopleParam, type ResponsibilityRow } from '@/models/peopleParams';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { suggestedRole } from '@/models/roleSuggestions';
import { newRoleId, OSCAL_ROLES, rolesFor } from '@/models/roles';
import { useRoleNames } from '@/features/shared/responsible/useRoles';
import { catalogCorrelationKey, getBootstrapSource, RESPONSIBILITIES_PREFIX } from './bootstrapProvenance';
import { choicesFromProfiles, keyOf, NO_CHOICES, planResponsibilities, withResponsibilities, type Choices } from './responsibilities';
import type { GenerateResult } from './generateNist';

/** Profiles of earlier runs that belong to this baseline. */
function earlier(profiles: readonly StoredArtifact<Profile>[], sourceUuid: string, isProfile: boolean, byCategory: boolean) {
  return profiles.filter((p) => {
    const key = getBootstrapSource(p.artifact.metadata.props) ?? '';
    if (isProfile) return key === `${RESPONSIBILITIES_PREFIX}${sourceUuid}` || p.uuid === sourceUuid;
    return byCategory ? key === 'isms' || key.startsWith('category:') : key === catalogCorrelationKey(sourceUuid);
  });
}

export interface ResponsibilityChoices {
  rows: ResponsibilityRow[];
  choices: Choices;
  setChoices: (change: (choices: Choices) => Choices) => void;
  /** Roles to choose from. */
  roles: string[];
  nameOf: (roleId: string) => string;
  addRole: (title: string) => void;
  startedFromEarlier: boolean;
  /** Rows whose tasks nobody has yet. */
  open: ResponsibilityRow[];
  /** Roles for them, by parameter (ADR-0107). */
  suggestions: Record<string, string[]>;
}

interface Assigned {
  /** What earlier runs assigned. */
  start: Choices;
  choices: Choices;
  titles: Record<string, string>;
}
const NOTHING: Assigned = { start: NO_CHOICES, choices: NO_CHOICES, titles: {} };

export function useResponsibilities(catalogs: StoredArtifact<Catalog>[], profiles: StoredArtifact<Profile>[], sourceUuid: string, byCategory: boolean, ssps: StoredArtifact<SystemSecurityPlan>[]) {
  const { directory, nameOf: knownName } = useRoleNames();
  // One for each source, so that what was assigned is there again when one comes back to it (ADR-0111 §2).
  const [states, setStates] = useState<Record<string, Assigned>>({});
  const key = `${byCategory} ${sourceUuid}`;
  const state = states[key] ?? NOTHING;
  const { choices, titles } = state;
  const change = (next: (s: Assigned) => Assigned) => setStates((all) => ({ ...all, [key]: next(all[key] ?? NOTHING) }));

  const rows = useMemo(() => {
    const source = sourceUuid ? findSourceEntryByUuid(buildWorkspaceIndex(catalogs, profiles), sourceUuid) : undefined;
    if (!source) return [];
    return responsibilityRows(activeControlEntries(uniqueCatalogControlEntries(source.controlsById)).map(([, c]) => c), practiceTitles(catalogs.map((c) => c.artifact)));
  }, [catalogs, profiles, sourceUuid]);

  useEffect(() => {
    const isProfile = profiles.some((p) => p.uuid === sourceUuid);
    const { choices: start, titles: used } = choicesFromProfiles(rows, earlier(profiles, sourceUuid, isProfile, byCategory), (id) => id, ssps);
    setStates((all) => {
      const known = all[key];
      const changed = known && known.choices !== known.start;
      return { ...all, [key]: changed ? { start, choices: known.choices, titles: { ...used, ...known.titles } } : { start, choices: start, titles: used } };
    });
  }, [rows, profiles, ssps, sourceUuid, byCategory, key]);

  const nameOf = (id: string) => titles[id] ?? knownName(id);
  const own = [...new Set([...Object.keys(titles), ...directory.roles.map((r) => r.id)])].filter((id) => !OSCAL_ROLES.includes(id));

  const has = (param: PeopleParam | undefined) => !param || (choices.roles[keyOf(param)]?.length ?? 0) > 0;
  const ownRoles = own.map((id) => ({ id, title: nameOf(id) }));
  const suggestions = Object.fromEntries(
    rows.flatMap((row) => {
      const role = suggestedRole(row.key, ownRoles);
      return role ? [row.lead, row.officer].filter((p) => p !== undefined && !has(p)).map((p) => [keyOf(p!), [role]]) : [];
    }),
  );

  return {
    rows,
    open: rows.filter((r) => !has(r.lead)),
    suggestions,
    choices,
    /** Only what differs from the start is worth a question before leaving, whatever the source. */
    changed: Object.values(states).some((s) => s.choices !== s.start),
    changedHere: choices !== state.start,
    startedFromEarlier: state.start !== NO_CHOICES && Object.keys(state.start.roles).length > 0,
    setChoices: (next: (c: Choices) => Choices) => change((s) => ({ ...s, choices: next(s.choices) })),
    roles: [...own, ...rolesFor('requirement')],
    nameOf,
    addRole(title: string) {
      const name = title.trim();
      if (!name || own.some((id) => nameOf(id) === name)) return;
      change((s) => ({ ...s, titles: { ...s.titles, [newRoleId(name, [...own, ...OSCAL_ROLES])]: name } }));
    },
    assign: (result: GenerateResult, overlayTitle: string) => withResponsibilities(result, planResponsibilities(rows, choices, nameOf, state.start), overlayTitle, profiles),
    /** A run wrote the choices. What is read again after it can come later than the next key (ADR-0096 §1). */
    saved: () => change((s) => ({ ...s, start: s.choices })),
    /** The user's own roles are known to all documents from now on. */
    async keepRoles() {
      const used = new Set(Object.values(choices.roles).flat());
      const fresh = own.filter((id) => used.has(id)).map((id) => ({ id, title: nameOf(id) }));
      await changePeople((d) => ({ ...d, roles: [...d.roles, ...fresh.filter((r) => !d.roles.some((x) => x.id === r.id))] }));
    },
  };
}
