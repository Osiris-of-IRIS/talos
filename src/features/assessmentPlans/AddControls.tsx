// Adds controls of the SSP to a plan that does not review them (ADR-0068 §3). Shown only while there
// is something to add. Decision IDs: ADR-0068, ADR-0055, ADR-0012.
import { useMemo, useState } from 'react';
import type { CatalogIndex } from '@/data/catalogResolution';
import { addableControls, withAddedControls } from '@/data/assessmentPlanGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { ControlSelectionChecklist } from '@/features/profiles/ControlSelectionChecklist';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  plan: AssessmentPlan;
  index: CatalogIndex | null;
  update: (fn: (plan: AssessmentPlan) => AssessmentPlan) => void;
}

export function AddControls({ plan, index, update }: Props) {
  const { t } = useI18n();
  const ssps = useWorkspaceSsps();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { importSsp, backMatter, reviewedControls } = plan;
  const ssp = useMemo(
    () => resolvePlanSsp({ importSsp, backMatter } as AssessmentPlan, ssps)?.artifact,
    [importSsp, backMatter, ssps],
  );
  // Depends on the reviewed controls only, so typing in the table does not search the SSP again.
  const addable = useMemo(
    () => (ssp && index ? addableControls({ reviewedControls } as AssessmentPlan, ssp, index) : null),
    [reviewedControls, ssp, index],
  );
  if (!ssp || !index || !addable || addable.size === 0) return null;
  return (
    <div>
      <button type="button" data-testid="ap-add-controls" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="add" /> {t('ap_add_controls', { count: String(addable.size) })}
      </button>
      {open && (
        <>
          <ControlSelectionChecklist
            controlsById={addable}
            selectedIds={selected}
            onChange={setSelected}
            dataTestId="ap-addable-controls"
          />
          <button
            type="button"
            data-testid="ap-add-controls-submit"
            disabled={selected.size === 0}
            onClick={() => {
              update((p) => withAddedControls(p, [...selected], ssp, index));
              setSelected(new Set());
              setOpen(false);
            }}
          >
            {t('ap_add_controls_submit')}
          </button>
        </>
      )}
    </div>
  );
}
