// Says which controls of its baseline an SSP lacks, and adds them (ADR-0098 §1). It never stands in the way.
// Decision IDs: ADR-0098, ADR-0055.
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { Control } from '@/models/control';
import { getControlHeadline } from '@/models/controlDisplay';
import type { SystemSecurityPlan } from '@/models/ssp';
import { Icon } from '@/shared/icon/Icon';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import './missingControls.css';

/** On the stored SSP: the page may have loaded it long ago. */
async function addControls(uuid: string, controls: readonly Control[]): Promise<void> {
  const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const stored = await repo.get(uuid);
  if (!stored) return;
  const next = structuredClone(stored.artifact);
  const requirements = next.controlImplementation.implementedRequirements;
  const has = new Set(requirements.map((r) => r.controlId));
  requirements.push(...controls.filter((c) => !has.has(c.id)).map((c) => ({ uuid: globalThis.crypto.randomUUID(), controlId: c.id })));
  await repo.update(uuid, next);
}

export function MissingControls({ ssp, missing, onAdded }: { ssp: StoredArtifact<SystemSecurityPlan>; missing: readonly Control[]; onAdded: () => void }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  if (missing.length === 0) return null;
  return (
    <div className="missing-controls" role="note" data-testid="ssp-missing">
      <p>
        <Icon name="warning" /> {t('ssp_missing_intro', { count: missing.length })}
      </p>
      <ul>
        {missing.map((control) => (
          <li key={control.id} data-testid="ssp-missing-control">{getControlHeadline(control)}</li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="ssp-missing-add"
        onClick={() => void addControls(ssp.uuid, missing).then(onAdded, (e: unknown) => showToast(errorMessage(t, e), 'error'))}
      >
        <Icon name="add" /> {t('ssp_missing_add', { count: missing.length })}
      </button>
    </div>
  );
}
