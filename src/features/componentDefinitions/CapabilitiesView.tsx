// Read-only list of a component-definition's capabilities (ADR-0047 §1/§7) — on the read page and,
// with a note, in the editor (no capability editor yet). Decision IDs: ADR-0047, ADR-0009.
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { Icon } from '@/shared/icon/Icon';

export function CapabilitiesView({
  cd,
  readOnlyNote = false,
}: {
  cd: ComponentDefinition;
  readOnlyNote?: boolean;
}) {
  const { t } = useI18n();
  const caps = cd.capabilities ?? [];
  const componentTitle = (uuid: string) =>
    cd.components?.find((c) => c.uuid === uuid)?.title ?? uuid;
  return (
    <section data-testid="cdef-capabilities">
      {readOnlyNote && (
        <p data-testid="capabilities-readonly-note">
          <small><Icon name="tip" /> {t('cdef_capabilities_readonly_note')}</small>
        </p>
      )}
      {caps.length === 0 && <EmptyTab>{t('cdef_capabilities_none')}</EmptyTab>}
      {caps.map((cap) => (
        <section key={cap.uuid} className="collapsible-section" data-testid="cdef-capability">
          <div className="collapsible-body">
            <strong>{cap.name}</strong>
            <MarkupView value={cap.description} multiline label={t('common_description')} />
            {(cap.incorporatesComponents ?? []).length > 0 && (
              <>
                <h4>{t('cdef_capability_components')}</h4>
                <ul>
                  {cap.incorporatesComponents!.map((ic) => (
                    <li key={ic.componentUuid}>
                      {componentTitle(ic.componentUuid)} — <MarkupView value={ic.description} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(cap.controlImplementations ?? []).length > 0 && (
              <p>
                <small>
                  {t('cdef_capability_control_implementations', {
                    count: cap.controlImplementations!.reduce(
                      (n, ci) => n + ci.implementedRequirements.length,
                      0,
                    ),
                  })}
                </small>
              </p>
            )}
            {cap.remarks && (
              <MarkupView value={cap.remarks} multiline label={t('md_remarks_label')} />
            )}
          </div>
        </section>
      ))}
    </section>
  );
}
