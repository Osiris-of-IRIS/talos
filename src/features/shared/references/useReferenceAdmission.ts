// Which documents a reference may name: no cycle of imports, and the compliance gate of that input. One rule for "Resolve…" above the tabs and in
// the back-matter. Without a reference nothing is built on the choice: only the document itself is left out. Decision IDs: ADR-0040, ADR-0067, ADR-0111.
import type { ArtifactReference, ReferenceKind } from '@/data/artifactReferences';
import type { GateConsumer } from '@/data/complianceCheck';
import { wouldCreateCycle } from '@/data/componentImportResolution';
import type { StoredArtifact } from '@/data/db';
import { wouldCreateProfileCycle } from '@/data/profileImportResolution';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Profile } from '@/models/profile';
import { useI18n } from '@/shared/i18n';

/** The compliance gate each reference already has where it is first picked (ADR-0040 §6). */
const CONSUMER: Record<ReferenceKind, GateConsumer> = {
  'profile-import': 'profile-import',
  'component-import': 'cdef-import',
  'control-source': 'cdef-control-implementation-source',
  'ssp-baseline': 'ssp-import-profile',
  'plan-ssp': 'assessment-plan-ssp',
  'results-plan': 'assessment-results-plan',
  'poam-ssp': 'poam-ssp',
  'poam-results': 'poam-results',
  'mapping-source': 'mapping-resource',
  'mapping-target': 'mapping-resource',
};
const NO_CANDIDATES: StoredArtifact[] = [];

/** `pool`: the stored documents. One imported in the dialog just now can be missing there. */
export function useReferenceAdmission(record: StoredArtifact, reference: ArtifactReference | undefined, pool: readonly StoredArtifact[]) {
  const { t } = useI18n();
  const gate = useInputGate(NO_CANDIDATES, reference ? CONSUMER[reference.kind] : 'mapping-resource');
  const of = <T,>(type: StoredArtifact['type'], r: StoredArtifact) => [...pool, r].filter((x) => x.type === type) as StoredArtifact<T>[];
  const cycle = (r: StoredArtifact): string | undefined => {
    if (reference?.kind === 'component-import' && wouldCreateCycle(record.uuid, r.uuid, of<ComponentDefinition>('componentDefinition', r))) return t('cdef_imports_cycle_error');
    if (reference?.kind === 'profile-import' && r.type === 'profile' && wouldCreateProfileCycle(record.uuid, r.uuid, of<Profile>('profile', r))) return t('profile_imports_cycle_error');
    return undefined;
  };
  return {
    exclude: (r: StoredArtifact) => r.uuid === record.uuid || cycle(r) !== undefined,
    async admit(r: StoredArtifact): Promise<true | string> {
      const refused = cycle(r);
      if (refused) return refused;
      if (!reference) return true;
      return (await gate.admit(r)) ? true : t('resolve_ref_blocked');
    },
    notice: gate.notice,
  };
}
