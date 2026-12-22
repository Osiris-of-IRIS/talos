// The short line below a document's title: version, last change and, for documents of others, where it comes from. The ids that
// make two entries "the same document" are in the Metadata tab. Decision IDs: ADR-0078, ADR-0046, ADR-0012.
import type { Origin } from '@/data/db';
import type { OscalArtifact } from '@/models/oscalBase';
import { formatVersionDate } from '@/models/publishedVersion';
import { useI18n } from '@/shared/i18n';

export function DocumentIdentity({ artifact, origin }: { artifact: OscalArtifact; origin: Origin }) {
  const { t, language } = useI18n();
  const { version, lastModified } = artifact.metadata;
  const parts = [
    version && t('identity_line_version', { version }),
    lastModified && t('identity_line_modified', { date: formatVersionDate(lastModified, language) }),
    origin !== 'user' && t(`list_origin_${origin}`),
  ].filter(Boolean);
  return (
    <p data-testid="document-identity" style={{ color: 'var(--color-text-muted)' }}>
      <small>{parts.join(' · ')}</small>
    </p>
  );
}
