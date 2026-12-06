// Blank-artifact factory for profiles. Decision IDs: ADR-0003, ADR-0007, ADR-0019, ADR-0032, ADR-0043.
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import { AS_IS_MERGE } from '@/models/profile';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { TALOS_DOCUMENT_ID_SCHEME } from '@/models/artifactIdentity';

export function createBlankProfile(): Profile {
  const uuid = globalThis.crypto.randomUUID();
  return {
    uuid,
    metadata: {
      title: '',
      version: '1.0.0',
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: new Date().toISOString(),
      // Stable identity across versions and export/re-import (ADR-0043): a TALOS document-id.
      documentIds: [{ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: uuid }],
      // Seed the mandatory creator role (ADR-0019) so authoring guides the user to add a party
      // with a name + email and assign it as the responsible creator.
      roles: [{ id: CREATOR_ROLE_ID, title: 'Creator' }],
    },
    imports: [],
    merge: AS_IS_MERGE,
  };
}
