// The features of TALOS in the order of the workflow: overview, then the three OSCAL layers as steps. One source for the
// homepage and the sidebar, so they cannot differ. Decision IDs: ADR-0081, ADR-0029, ADR-0006, ADR-0011, ADR-0026, ADR-0082, ADR-0099, ADR-0110, ADR-0114.
import type { OscalArtifactType } from '@/models/oscalBase';
import type { IconName } from '@/shared/icon/Icon';

export type LayerId = 'Overview' | 'Control' | 'Implementation' | 'Assessment';

export interface Feature {
  titleKey: string;
  /** Said to those who want the background (ADR-0066). */
  descriptionKey: string;
  path: string;
  /** Beside the title; alone only in the closed sidebar, where the title is its name. */
  icon: IconName;
  /** What the homepage counts for it. */
  counts?: OscalArtifactType | 'assets';
}

/** A feature that creates something: `titleKey` names its page, `actionKey` says what one gets. */
export interface Action extends Feature {
  actionKey: string;
  /** The kind of document one gets, so that people learn OSCAL's name for it. */
  creates: OscalArtifactType;
  /** Set: not available, and why (ADR-0026). */
  disabledKey?: string;
}

export interface FeatureGroup {
  layer: LayerId;
  titleKey: string;
  descriptionKey: string;
  /** Absent for the overview. */
  step?: 1 | 2 | 3;
  features: Feature[];
  actions: Action[];
}

const feature = (name: string, path: string, icon: IconName, counts?: Feature['counts']): Feature => ({
  titleKey: `landing_feature_${name}`,
  descriptionKey: `landing_feature_${name}_desc`,
  path,
  icon,
  ...(counts ? { counts } : {}),
});
const action = (name: string, path: string, icon: IconName, actionKey: string, creates: OscalArtifactType, disabledKey?: string): Action => ({
  ...feature(name, path, icon),
  actionKey,
  creates,
  ...(disabledKey ? { disabledKey } : {}),
});

export function navigationGroups(hasAssets: boolean): FeatureGroup[] {
  return [
    {
      layer: 'Overview',
      titleKey: 'home_overview',
      descriptionKey: 'home_overview_desc',
      features: [feature('dashboard', '/dashboard', 'dashboard'), feature('architecture', '/architecture', 'architecture'), feature('responsibilities', '/responsibilities', 'role')],
      actions: [],
    },
    {
      layer: 'Control',
      titleKey: 'home_step_control',
      descriptionKey: 'home_step_control_desc',
      step: 1,
      features: [
        feature('library', '/library', 'library'),
        feature('catalogs', '/catalogs', 'catalog', 'catalog'),
        feature('profiles', '/profiles', 'profile', 'profile'),
        feature('mappings', '/mappings', 'mapping', 'mappingCollection'),
        feature('starchart', '/starchart', 'starchart'),
      ],
      actions: [action('profile_assistant', '/profiles/assistant', 'profileAssistant', 'home_action_profile', 'profile')],
    },
    {
      layer: 'Implementation',
      titleKey: 'home_step_implementation',
      descriptionKey: 'home_step_implementation_desc',
      step: 2,
      features: [
        feature('assets', '/assets', 'assets', 'assets'),
        feature('processes', '/processes', 'process'),
        feature('ssps', '/ssps', 'ssp', 'systemSecurityPlan'),
        feature('ssp_groups', '/ssp-groups', 'group'),
        feature('component_definitions', '/component-definitions', 'componentDefinition', 'componentDefinition'),
      ],
      actions: [
        action('bootstrap', '/bootstrap', 'bootstrap', 'home_action_bootstrap', 'systemSecurityPlan', hasAssets ? undefined : 'landing_bootstrap_disabled_title'),
        action('component_definition_assistant', '/component-definitions/assistant', 'componentDefinitionAssistant', 'home_action_component_definition', 'componentDefinition'),
      ],
    },
    {
      layer: 'Assessment',
      titleKey: 'home_step_assessment',
      descriptionKey: 'home_step_assessment_desc',
      step: 3,
      features: [
        feature('assessment_plans', '/assessment-plans', 'plan', 'assessmentPlan'),
        feature('assessment_results', '/assessment-results', 'results', 'assessmentResults'),
        feature('risks', '/risks', 'risk'),
        feature('poams', '/poams', 'poam', 'planOfActionAndMilestones'),
      ],
      actions: [action('assessment_assistant', '/assessment-plans/assistant', 'planAssistant', 'home_action_assessment', 'assessmentPlan')],
    },
  ];
}
