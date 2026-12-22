// Blank-artifact factory for component-definitions. Decision IDs: ADR-0003, ADR-0007, ADR-0019, ADR-0043.
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { newDocumentId } from '@/models/artifactIdentity';
import { nowTimestamp } from '@/models/timestamps';

export function createBlankComponentDefinition(): ComponentDefinition {
  const uuid = globalThis.crypto.randomUUID();
  return {
    uuid,
    metadata: {
      title: '',
      version: '1.0.0',
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: nowTimestamp(),
      // Stable identity across versions and export/re-import (ADR-0043, ADR-0062): a TALOS document-id.
      documentIds: [newDocumentId()],
      // Seed the mandatory creator role (ADR-0019) so authoring guides the user to add a party
      // with a name + email and assign it as the responsible creator.
      roles: [{ id: CREATOR_ROLE_ID, title: 'Creator' }],
    },
    components: [],
  };
}
