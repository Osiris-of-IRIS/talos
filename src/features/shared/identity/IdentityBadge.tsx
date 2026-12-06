// List badge for a record that is the same OSCAL document as other records in the workspace
// (ADR-0043): shows its version and the others' title + version, so kept versions and duplicates
// stored before ADR-0043 are visible. Nothing is merged or deleted automatically.
// Decision IDs: ADR-0043, ADR-0011, ADR-0012.
import type { IdentityRecord } from '@/models/artifactIdentity';
import { useI18n } from '@/shared/i18n';

export function IdentityBadge({
  record,
  others,
}: {
  record: IdentityRecord;
  others: readonly IdentityRecord[] | undefined;
}) {
  const { t } = useI18n();
  if (!others || others.length === 0) return null;
  const unknown = t('identity_unknown');
  const list = others
    .map((o) =>
      t('identity_badge_other', {
        title: o.artifact.metadata.title,
        version: o.artifact.metadata.version || unknown,
      }),
    )
    .join(', ');
  return (
    <small
      data-testid="identity-badge"
      title={t('identity_badge_title')}
      style={{ color: 'var(--color-text-muted)' }}
    >
      ⧉{' '}
      {t('identity_badge', { version: record.artifact.metadata.version || unknown, others: list })}
    </small>
  );
}
