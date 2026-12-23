/** The read page and the icon of a document; the name of its type is `document_type_<type>`. Decision IDs: ADR-0081, ADR-0082, ADR-0047. */
import type { OscalArtifactType } from '@/models/oscalBase';
import type { IconName } from '@/shared/icon/Icon';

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

export const DOCUMENT_ICON: Record<OscalArtifactType, IconName> = {
  catalog: 'catalog',
  profile: 'profile',
  mappingCollection: 'mapping',
  componentDefinition: 'componentDefinition',
  systemSecurityPlan: 'ssp',
  assessmentPlan: 'plan',
  assessmentResults: 'results',
  planOfActionAndMilestones: 'poam',
};
