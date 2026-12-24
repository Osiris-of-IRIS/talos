// Reusable control renderer: compact one-line statement (lists, pickers) or, with `full`, the whole
// statement via <Statement> (read pages, ADR-0051 §5). Decision IDs: ADR-0016, ADR-0051, ADR-0008,
// ADR-0009, ADR-0010, ADR-0012, ADR-0055 (withdrawn controls greyed and labelled).
import { useMemo } from 'react';
import { Markup } from '@/shared/Markup';
import { useI18n } from '@/shared/i18n';
import { useTooltip } from '@/shared/useTooltip';
import {
  getControlHeadline,
  getControlAltIdentifier,
  getStatementSegments,
  flattenParts,
} from '@/models/controlDisplay';
import type { Control } from '@/models/control';
import type { ParamLayer } from '@/models/paramResolution';
import { isWithdrawn } from '@/models/controlDiff';
import { Statement } from './Statement';
import { RequirementStateBadge } from './RequirementStateBadge';
import './controlDisplay.css';

interface Props {
  control: Control;
  /** set-parameters from the referencing requirement, overriding param display values. */
  setParameters?: { paramId: string; values?: string[] }[];
  /** Href that opens the catalog in the external Stand-der-Technik-Viewer (ADR-0008). */
  viewerUrl?: string;
  statementMaxChars?: number;
  /** Whole statement with items and resolved params instead of the one-line form (ADR-0051). */
  full?: boolean;
  /** Value layers above `setParameters` (e.g. an SSP by-component), highest first (ADR-0051 §1). */
  layers?: ParamLayer[];
  /** The control is gone from the SSP's baseline; `control` is its last known content (ADR-0055). */
  removed?: boolean;
}

const NO_LAYERS: ParamLayer[] = [];

export function ControlDisplay({ control, setParameters, viewerUrl, statementMaxChars, full, layers = NO_LAYERS, removed = false }: Props) {
  const { t } = useI18n();
  const headline = getControlHeadline(control);
  const tooltip = useTooltip();
  const segments = getStatementSegments(control, setParameters, statementMaxChars);

  const allLayers = useMemo<ParamLayer[]>(
    () => (setParameters ? [...layers, { source: 'requirement', setParameters }] : layers),
    [layers, setParameters],
  );
  const hasStatement = (control.parts ?? []).some((p) => p.name === 'statement');
  const Root = full ? 'div' : 'span';
  const notRequired = removed ? 'removed' : isWithdrawn(control) ? 'withdrawn' : undefined;
  const className = ['control-display', full && 'control-display-full', notRequired && 'is-not-required'].filter(Boolean).join(' ');

  return (
    <Root className={className} data-testid="control-display" tabIndex={0} {...tooltip.owner}>
      {viewerUrl ? (
        <a
          className="control-headline"
          data-testid="control-headline"
          href={viewerUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={t('control_viewer_link_title')}
        >
          {headline}
        </a>
      ) : (
        <span className="control-headline" data-testid="control-headline">
          {headline}
        </span>
      )}

      {notRequired && (
        <>
          {' '}
          <RequirementStateBadge state={notRequired} />
        </>
      )}

      {full && hasStatement ? (
        <Statement control={control} layers={allLayers} />
      ) : (
        <span className="control-statement" data-testid="control-statement">
          {' — '}
          {segments.map((seg, i) =>
            seg.type === 'param' ? (
              <span key={i} className="control-param" data-testid="control-param">
                {seg.text}
              </span>
            ) : (
              <Markup key={i} value={seg.text} />
            ),
          )}
        </span>
      )}

      {tooltip.shown && <ControlTooltip id={tooltip.id} control={control} />}
    </Root>
  );
}

function ControlTooltip({ id, control }: { id: string; control: Control }) {
  const { t } = useI18n();
  return (
    <span className="control-tooltip" role="tooltip" id={id} data-testid="control-tooltip">
      <div>
        <strong>{t('control_tooltip_id_label')}</strong> {control.id}
      </div>
      <div>
        <strong>{t('control_tooltip_uuid_label')}</strong> {getControlAltIdentifier(control) ?? '—'}
      </div>
      <div>
        <strong>{t('control_tooltip_class_label')}</strong> {control.class ?? '—'}
      </div>
      {flattenParts(control.parts).map((p, i) => (
        <div key={i} data-testid="control-tooltip-part">
          <strong>{p.name}:</strong> <Markup value={p.prose} />
        </div>
      ))}
    </span>
  );
}
