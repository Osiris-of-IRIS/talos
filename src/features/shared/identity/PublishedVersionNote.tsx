// "A newer version is published in the BSI library" — list badge (compact) or detail-page note with
// an "update from the library" button that runs the normal adopt (ADR-0043 dialog: update in place /
// keep both / cancel). Source: the bundled library index (PO Q6). Decision IDs: ADR-0046, ADR-0043, ADR-0012.
import { getLibraryManifest } from '@/data/libraryLoader';
import { formatVersionDate, publishedVersionOf } from '@/models/publishedVersion';
import type { IdentityRecord } from '@/models/artifactIdentity';
import type { OscalArtifactType } from '@/models/oscalBase';
import { useI18n } from '@/shared/i18n';
import { useLibraryAdopt } from '@/features/library/useLibraryAdopt';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  type: OscalArtifactType;
  record: IdentityRecord;
  /** a short badge for list rows; the full note with the update button otherwise */
  compact?: boolean;
  /** called after the update ran (whatever the user chose), e.g. to reload the record */
  onUpdated?: () => void;
}

export function PublishedVersionNote({ type, record, compact, onUpdated }: Props) {
  const { t, language } = useI18n();
  const published = publishedVersionOf(type, record, getLibraryManifest().entries);
  if (!published || published.state !== 'newer') return null;
  const { entry } = published;
  const date = formatVersionDate(entry.lastModified, language);
  const detail = t('published_version_detail', { version: entry.version ?? '—', date });
  if (compact) {
    return (
      <small data-testid="published-version" title={detail} style={{ color: 'var(--color-warning, #a15c00)' }}>
        <Icon name="update" /> {t('published_version_badge', { date })}
      </small>
    );
  }
  return <PublishedVersionDetail entry={entry} text={`${t('published_version_note')} ${detail}`} onUpdated={onUpdated} />;
}

function PublishedVersionDetail({
  entry,
  text,
  onUpdated,
}: {
  entry: Parameters<ReturnType<typeof useLibraryAdopt>['adoptEntry']>[0];
  text: string;
  onUpdated?: () => void;
}) {
  const { t } = useI18n();
  const { adoptEntry, dialog, busy } = useLibraryAdopt();
  return (
    <p data-testid="published-version" role="status">
      <Icon name="update" /> {text}{' '}
      <button
        type="button"
        data-testid="published-version-update"
        disabled={busy}
        onClick={() =>
          void adoptEntry(entry).then(async (result) => {
            onUpdated?.();
            // The BSI rules check ends after the update and adds its result to the record (ADR-0061).
            if (await result?.bsiRules) onUpdated?.();
          })
        }
      >
        {t('published_version_update')}
      </button>
      {dialog}
    </p>
  );
}
