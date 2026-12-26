// Catalogs list + upload (read-only sources; the external viewer is in the menu, ADR-0008). Decision IDs: ADR-0077, ADR-0008.
import { viewerHref } from '@/config';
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
      heading={t('landing_feature_catalogs')}
      empty={t('catalog_empty')}
      hint={<small>{t('catalog_readonly_hint')}</small>}
      uploadLabel={t('catalog_upload')}
      row={(record) => {
        const viewer = viewerHref(record.identity?.libraryPath);
        return viewer
          ? {
              menu: (
                <a className="popover-choice" href={viewer} target="_blank" rel="noopener noreferrer">
                  ≡ {t('catalog_view_in_viewer')}
                </a>
              ),
            }
          : {};
      }}
    />
  );
}
