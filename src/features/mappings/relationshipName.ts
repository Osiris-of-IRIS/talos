// A mapping's relationship in words; one OSCAL does not name is shown as written. Decision IDs: ADR-0071.
import { MAPPING_RELATIONSHIPS } from '@/models/mappingCollection';
import type { useI18n } from '@/shared/i18n';

export const relationshipName = (t: ReturnType<typeof useI18n>['t'], relationship: string) =>
  (MAPPING_RELATIONSHIPS as readonly string[]).includes(relationship)
    ? t(`mapping_rel_${relationship}`)
    : relationship;
