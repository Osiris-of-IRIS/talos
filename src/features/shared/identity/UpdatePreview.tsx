// What an update of a loaded catalog or profile changes, inside the version dialog: one collapsed
// list per kind of change, then the SSPs that use a removed or withdrawn control.
// Decision IDs: ADR-0055, ADR-0043, ADR-0012, ADR-0016.
import { useI18n } from '@/shared/i18n';
import { getControlHeadline } from '@/models/controlDisplay';
import type { Control } from '@/models/control';
import type { ControlChangeAspect } from '@/models/controlDiff';
import type { UpdatePreview as Preview } from '@/data/updateImpact';
import './updatePreview.css';

type Kind = 'removed' | 'withdrawn' | 'changed' | 'added';
const KINDS: readonly Kind[] = ['removed', 'withdrawn', 'changed', 'added'];

export function UpdatePreview({ preview }: { preview: Preview }) {
  const { t } = useI18n();
  if (preview.status !== 'ready') {
    return <p data-testid="update-preview">{t('update_preview_sources_missing')}</p>;
  }
  const { diff, ssps } = preview;
  const rows: Record<Kind, { control: Control; aspects?: ControlChangeAspect[] }[]> = {
    removed: diff.removed.map((control) => ({ control })),
    withdrawn: diff.withdrawn.map((control) => ({ control })),
    changed: diff.changed,
    added: diff.added.map((control) => ({ control })),
  };
  const shown = KINDS.filter((kind) => rows[kind].length > 0);
  return (
    <section data-testid="update-preview" className="update-preview">
      <h3>{t('update_preview_heading')}</h3>
      {shown.length === 0 && <p>{t('update_preview_none')}</p>}
      {shown.map((kind) => (
        <details key={kind} data-testid={`update-preview-${kind}`}>
          <summary>{t(`update_preview_${kind}`, { count: rows[kind].length })}</summary>
          <ul>
            {rows[kind].map(({ control, aspects }) => (
              <li key={control.id} title={control.id}>
                {getControlHeadline(control)}
                {aspects && <small> · {aspects.map((a) => t(`update_preview_aspect_${a}`)).join(', ')}</small>}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {ssps.length > 0 && (
        <div data-testid="update-preview-ssps">
          <p>{t('update_preview_ssps')}</p>
          <ul>
            {ssps.map((s) => (
              <li key={s.uuid}>{t('update_preview_ssp', { title: s.title, removed: s.removed, withdrawn: s.withdrawn })}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
