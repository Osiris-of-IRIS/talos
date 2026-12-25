// Offers what component-definitions already describe for the controls of an SSP, and fills what the user selects (ADR-0102 §1).
// Decision IDs: ADR-0102, ADR-0040, ADR-0016.
import { useMemo, useState } from 'react';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { IMPLEMENTATION_STATUS_VALUES, type ImplementationStatus } from '@/models/implementationStatus';
import { getReadableHeadline } from '@/models/readableId';
import type { SystemSecurityPlan } from '@/models/ssp';
import { MarkupView } from '@/shared/MarkupView';
import { Modal } from '@/shared/Modal';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { fillProposals, withFilled } from './fillSsp';

interface Props {
  ssp: SystemSecurityPlan;
  /** Only OSCAL-compliant ones (gate G2d). */
  componentDefinitions: readonly StoredArtifact<ComponentDefinition>[];
  index: CatalogIndex | null;
  /** Applied to the latest draft. */
  onFill: (change: (ssp: SystemSecurityPlan) => SystemSecurityPlan) => void;
}

export function FillFromDefinitions({ ssp, componentDefinitions, index, onFill }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<ImplementationStatus | ''>('');
  const stateOf = useMemo(() => requirementStateResolver(index, ssp.importProfile?.href, ssp.backMatter), [index, ssp.importProfile?.href, ssp.backMatter]);
  const proposals = useMemo(
    () => fillProposals(ssp, componentDefinitions, (id) => stateOf(id).control, (id) => !isNotRequired(stateOf(id).state)),
    [ssp, componentDefinitions, stateOf],
  );
  if (proposals.length === 0) return null;
  const chosen = proposals.filter((p) => !left.has(p.id));
  const toggle = (id: string) =>
    setLeft((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <div role="note" data-testid="fill-offer">
      <p>
        <Icon name="tip" /> {t('fill_offer', { count: proposals.length })}{' '}
        <button type="button" data-testid="fill-open" onClick={() => setOpen(true)}>
          {t('fill_open')}
        </button>
      </p>
      <Modal open={open} onClose={() => setOpen(false)} title={t('fill_title')}>
        <p>{t('fill_intro')}</p>
        <ul className="fill-proposals">
          {proposals.map((p) => {
            const { control } = stateOf(p.controlId);
            return (
              <li key={p.id} data-testid="fill-proposal" data-control-id={p.controlId}>
                <label>
                  <input type="checkbox" checked={!left.has(p.id)} onChange={() => toggle(p.id)} /> <strong>{control ? getReadableHeadline(control) : p.controlId}</strong>
                </label>{' '}
                <small>
                  {p.component.title} · {p.source}
                </small>
                <MarkupView value={p.description} label={t('common_description')} />
              </li>
            );
          })}
        </ul>
        <Field label={t('fill_status')} hint={t('fill_status_hint')}>
          <select value={status} onChange={(e) => setStatus(e.target.value as ImplementationStatus | '')} data-testid="fill-status">
            <option value="">{t('fill_status_open')}</option>
            {IMPLEMENTATION_STATUS_VALUES.filter((s) => s !== 'not-applicable').map((s) => (
              <option key={s} value={s}>
                {t(`implementation_status_${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          data-testid="fill-confirm"
          disabled={chosen.length === 0}
          onClick={() => {
            onFill((draft) => withFilled(draft, chosen, status || undefined));
            setOpen(false);
          }}
        >
          {t('fill_confirm', { count: chosen.length })}
        </button>{' '}
        <button type="button" onClick={() => setOpen(false)}>
          {t('common_cancel')}
        </button>
      </Modal>
    </div>
  );
}
