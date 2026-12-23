/** The read page of a document; its name is `document_type_<type>`. Decision IDs: ADR-0081, ADR-0047. */
import type { OscalArtifactType } from '@/models/oscalBase';

const LIST_PATH: Record<OscalArtifactType, string> = {
  catalog: '/catalogs',
  profile: '/profiles',
  mappingCollection: '/mappings',
  componentDefinition: '/component-definitions',
  systemSecurityPlan: '/ssps',
  assessmentPlan: '/assessment-plans',
  assessmentResults: '/assessment-results',
  planOfActionAndMilestones: '/poams',
};

export const documentPath = (type: OscalArtifactType, uuid: string) => `${LIST_PATH[type]}/${uuid}`;
