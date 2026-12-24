// BSI's `scope` of a component-definition: which of its sources is the catalog it refers to (ADR-0088).
// Decision IDs: ADR-0088, ADR-0069.
import type { ComponentDefinition } from '@/models/componentDefinition';
import { getReferenceCatalog, withReferenceCatalog } from '@/models/scopeProps';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';

export function ReferenceCatalogField({ cd, onChange }: { cd: ComponentDefinition; onChange: (next: ComponentDefinition) => void }) {
  const { t } = useI18n();
  const current = getReferenceCatalog(cd.metadata.props) ?? '';
  const sources = [...(cd.components ?? []), ...(cd.capabilities ?? [])].flatMap((c) => c.controlImplementations ?? []).map((ci) => ci.source);
  const hrefs = [...new Set([...sources.filter((s) => s.startsWith('#')), ...(current ? [current] : [])])];
  const titleOf = (href: string) => cd.backMatter?.resources?.find((r) => `#${r.uuid}` === href)?.title ?? href;
  return (
    <Field label={t('md_reference_catalog_label')} hint={t('md_reference_catalog_hint')}>
      <select
        data-testid="md-reference-catalog"
        value={current}
        onChange={(e) => onChange({ ...cd, metadata: { ...cd.metadata, props: withReferenceCatalog(cd.metadata.props, e.target.value) } })}
      >
        <option value="">{t('common_none')}</option>
        {hrefs.map((href) => (
          <option key={href} value={href}>
            {titleOf(href)}
          </option>
        ))}
      </select>
    </Field>
  );
}
