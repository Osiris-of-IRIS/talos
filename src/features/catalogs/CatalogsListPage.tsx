// Catalogs list + upload (read-only sources; the external viewer is in the menu, ADR-0008). Decision IDs: ADR-0077, ADR-0008.
import { VIEWER_URL } from '@/config';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useI18n } from '@/shared/i18n';
import { useCatalogsStore } from './store';

export function CatalogsListPage() {
  const { t } = useI18n();
  return (
    <ArtifactListPage
      useStore={useCatalogsStore}
      type="catalog"
      name="catalog"
      path="catalogs"
      heading={`📘 ${t('landing_feature_catalogs')}`}
      empty={t('catalog_empty')}
      hint={<small>{t('catalog_readonly_hint')}</small>}
      uploadLabel={t('catalog_upload')}
      row={() => ({
        menu: (
          <a className="popover-choice" href={VIEWER_URL} target="_blank" rel="noopener noreferrer">
            ≡ {t('catalog_view_in_viewer')}
          </a>
        ),
      })}
    />
  );
}
