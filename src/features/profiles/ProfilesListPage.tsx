// Profile list + upload. Decision IDs: ADR-0077, ADR-0032 (feature CTRL-001, T-200).
import { Link } from 'react-router-dom';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useProfilesStore } from './store';

export function ProfilesListPage() {
  const { t } = useI18n();
  return (
    <ArtifactListPage
      useStore={useProfilesStore}
      type="profile"
      name="profile"
      path="profiles"
      heading={t('landing_feature_profiles')}
      empty={t('profile_empty')}
      actions={
        <>
          <Link to="/profiles/new" data-testid="profile-new">
            <Icon name="add" /> {t('profile_new')}
          </Link>
          <Link to="/profiles/assistant" data-testid="profile-assistant-link">
            <Icon name="profileAssistant" /> {t('profile_assistant_link')}
          </Link>
        </>
      }
    />
  );
}
