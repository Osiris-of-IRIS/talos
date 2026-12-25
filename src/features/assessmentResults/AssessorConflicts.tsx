// Names who assessed controls they implement themselves; it forbids nothing (ADR-0058 §2b). Decision IDs: ADR-0058, ADR-0016.
import { useMemo } from 'react';
import { sspOfResults } from '@/data/assessedSsp';
import { assessorConflicts } from '@/data/assessorConflicts';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { usePeople } from '@/data/peopleStore';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { getReadableId } from '@/models/readableId';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export function AssessorConflicts({ results, index }: { results: AssessmentResults; index: CatalogIndex | null }) {
  const { t } = useI18n();
  const plans = useWorkspaceArtifacts<AssessmentPlan>('assessmentPlan');
  const ssps = useWorkspaceSsps();
  const directory = usePeople();
  const conflicts = useMemo(() => {
    const ssp = sspOfResults(results, plans, ssps);
    return ssp ? assessorConflicts(results, ssp.artifact, directory) : [];
  }, [results, plans, ssps, directory]);
  if (conflicts.length === 0) return null;
  const nameOf = (id: string) => {
    const control = index ? resolveControl(index, id)?.control : undefined;
    return control ? getReadableId(control) : id;
  };
  return (
    <div role="note" className="artifact-warning" data-testid="ar-conflicts">
      <p>
        <Icon name="warning" /> {t('ar_conflict_intro')}
      </p>
      <ul>
        {conflicts.map(({ name, controlIds }) => (
          <li key={name}>
            {name}: {controlIds.map(nameOf).join(', ')}
          </li>
        ))}
      </ul>
    </div>
  );
}
