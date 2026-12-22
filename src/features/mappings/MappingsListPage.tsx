// Mapping collections: list and upload (read-only, PO Q11); selected ones open in the starchart.
// Decision IDs: ADR-0077, ADR-0071, ADR-0075.
import { Link } from 'react-router-dom';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { starchartPath } from '@/features/starchart/path';
import { useI18n } from '@/shared/i18n';
import { useMappingsStore } from './store';

export function MappingsListPage() {
  const { t } = useI18n();
  return (
    <ArtifactListPage
      useStore={useMappingsStore}
      type="mappingCollection"
      name="mapping"
      path="mappings"
      heading={`🔀 ${t('landing_feature_mappings')}`}
      empty={t('mapping_empty')}
      hint={<small>{t('mapping_readonly_hint')}</small>}
      uploadLabel={t('mapping_upload')}
      bulkActions={(uuids) => (
        <Link className="button-link" to={starchartPath(uuids)} data-testid="mapping-starchart-selected">
          ✨ {t('starchart_open_selected')}
        </Link>
      )}
    />
  );
}
