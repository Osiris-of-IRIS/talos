// Read-only identity line on detail pages: document-id(s), version, last modified — explains why
// two entries are "the same document" (ADR-0043 follow-up, PO 2026-12-13). Decision IDs: ADR-0043, ADR-0046, ADR-0012.
import type { OscalArtifact } from '@/models/oscalBase';
import { formatVersionDate } from '@/models/publishedVersion';
import { useI18n } from '@/shared/i18n';

export function DocumentIdentity({ artifact }: { artifact: OscalArtifact }) {
  const { t, language } = useI18n();
  const md = artifact.metadata;
  const ids = md.documentIds ?? [];
  const parts = [
    ids.length > 0 ? t('identity_line_ids', { ids: ids.map((d) => d.identifier).join(', ') }) : t('identity_line_no_ids'),
    md.version ? t('identity_line_version', { version: md.version }) : null,
    md.lastModified ? t('identity_line_modified', { date: formatVersionDate(md.lastModified, language) }) : null,
  ].filter(Boolean);
  return (
    <p data-testid="document-identity" style={{ color: 'var(--color-text-muted)' }}>
      <small title={ids.map((d) => `${d.scheme ?? '—'}: ${d.identifier}`).join('\n') || undefined}>{parts.join(' · ')}</small>
    </p>
  );
}
