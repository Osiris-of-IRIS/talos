// Mapping collections: list and upload (read-only, PO Q11); selected ones open in the starchart.
// Decision IDs: ADR-0077, ADR-0071, ADR-0075, ADR-0080.
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { StarchartLink } from '@/features/starchart/StarchartLink';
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
        <StarchartLink mappings={uuids} from={t('landing_feature_mappings')} testId="mapping-starchart-selected" />
      )}
    />
  );
}
