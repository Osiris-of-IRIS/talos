// Component-definition list + upload. Decision IDs: ADR-0077, ADR-0014 (feature IMPL-001).
import { Link } from 'react-router-dom';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useComponentDefinitionsStore } from './store';

export function ComponentDefinitionsListPage() {
  const { t } = useI18n();
  return (
    <ArtifactListPage
      useStore={useComponentDefinitionsStore}
      type="componentDefinition"
      name="compdef"
      path="component-definitions"
      heading={t('landing_feature_component_definitions')}
      empty={t('cdef_empty')}
      actions={
        <Link to="/component-definitions/new" data-testid="compdef-new">
          <Icon name="add" /> {t('cdef_new')}
        </Link>
      }
    />
  );
}
