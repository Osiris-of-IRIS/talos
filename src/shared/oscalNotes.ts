/**
 * What TALOS explains about OSCAL (ADR-0084), shown by `<OscalNote>` with the option of ADR-0066. The text of each is
 * `oscal_note_<id>`. A tab is named with its type of document, as "imports" of a profile and of a component-definition differ.
 * Decision IDs: ADR-0084.
 */
import type { OscalArtifactType } from '@/models/oscalBase';

export const OSCAL_NOTES = [
  'document_catalog',
  'document_profile',
  'document_mappingCollection',
  'document_componentDefinition',
  'document_systemSecurityPlan',
  'document_assessmentPlan',
  'document_assessmentResults',
  'document_planOfActionAndMilestones',
  'tab_metadata',
  'tab_back-matter',
  'tab_catalog_grouping',
  'tab_catalog_controls',
  'tab_profile_imports',
  'tab_profile_grouping',
  'tab_profile_modify',
  'tab_componentDefinition_imports',
  'tab_componentDefinition_components',
  'tab_componentDefinition_capabilities',
  'tab_systemSecurityPlan_import-profile',
  'tab_systemSecurityPlan_characteristics',
  'tab_systemSecurityPlan_implementation',
  'tab_systemSecurityPlan_control-implementation',
  'tab_assessmentPlan_import-ssp',
  'tab_assessmentPlan_controls',
  'tab_assessmentPlan_tasks',
  'tab_assessmentPlan_terms',
  'tab_assessmentPlan_subjects',
  'tab_assessmentResults_plan',
  'tab_assessmentResults_results',
  'tab_planOfActionAndMilestones_source',
  'tab_planOfActionAndMilestones_items',
  'tab_mappingCollection_mappings',
  'tab_mappingCollection_coverage',
  'tab_mappingCollection_gaps',
  'tab_mappingCollection_provenance',
  'assistant_profile',
  'assistant_component_definition',
  'assistant_bootstrap',
  'assistant_assessment_plan',
  'field_language',
  'field_keywords',
  'field_link_href',
  'field_source',
  'field_by_component',
  'field_implementation_status',
  'field_authorization_boundary',
  'field_system_id_type',
  'field_task_type',
] as const;

export type OscalNoteId = (typeof OSCAL_NOTES)[number];

const known = (id: string): id is OscalNoteId => (OSCAL_NOTES as readonly string[]).includes(id);

/** The note of a tab; none for a tab that is no part of OSCAL and says so itself. */
export function noteOfTab(type: OscalArtifactType, tab: string): OscalNoteId | undefined {
  return [`tab_${type}_${tab}`, `tab_${tab}`].find(known);
}
