// What one needs to decide about a proposal (ADR-0092 §17): what the control requires, and what a new document will contain. Loaded when
// it is opened: a tool can bring hundreds of results. What a program wrote stays plain text. Decision IDs: ADR-0092, ADR-0055.
import { useState, type ReactNode } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { poamRowsOf } from '@/data/poamRows';
import { requirementStateResolver } from '@/data/requirementState';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { SystemSecurityPlan } from '@/models/ssp';
import { getControlLabel } from '@/models/controlDisplay';
import { useI18n } from '@/shared/i18n';
import { errorMessage, type Translate } from '@/shared/messages';
import { statusKey } from '@/features/poams/poamStatus';
import { planOf, poamOf } from './drafts';
import { controlFactsOf } from './facts';
import type { DocumentProposal, ImplementationProposal, ResultProposal } from './store';

/** Loads each time it is opened: the documents may have changed since. */
function OnDemand<T>({ testId, label, load, children }: { testId: string; label: string; load: () => Promise<T>; children: (loaded: T) => ReactNode }) {
  const { t } = useI18n();
  const [state, setState] = useState<{ loaded: T } | { error: unknown } | null>(null);
  const onToggle = (open: boolean) => {
    if (!open) return;
    setState(null);
    load().then(
      (loaded) => setState({ loaded }),
      (error: unknown) => setState({ error }),
    );
  };
  return (
    <details data-testid={testId} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>{label}</summary>
      {state === null ? t('common_loading') : 'error' in state ? <p role="alert">{errorMessage(t, state.error)}</p> : children(state.loaded)}
    </details>
  );
}

async function requirementOf(p: ImplementationProposal | ResultProposal) {
  const ssps = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const plan = p.kind === 'result' ? await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').get(p.document.uuid) : undefined;
  const ssp = p.kind === 'implementation' ? await ssps.get(p.document.uuid) : plan && resolvePlanSsp(plan.artifact, await ssps.getAll());
  const { control } = requirementStateResolver(await loadWorkspaceIndex(), ssp?.artifact.importProfile.href, ssp?.artifact.backMatter)(p.control.id);
  const requirement = ssp?.artifact.controlImplementation.implementedRequirements.find((r) => r.controlId === p.control.id);
  return control && { control, setParameters: requirement?.setParameters };
}

/** As the profile of the SSP tailors it. */
export function Requirement({ proposal }: { proposal: ImplementationProposal | ResultProposal }) {
  const { t } = useI18n();
  return (
    <OnDemand testId="automation-requires" label={t('auto_requires')} load={() => requirementOf(proposal)}>
      {(found) => (found ? <ControlDisplay full control={found.control} setParameters={found.setParameters} /> : t('auto_requires_unknown'))}
    </OnDemand>
  );
}

interface Row {
  id: string;
  name: string;
  text: string;
}
async function contentOf(p: DocumentProposal, t: Translate): Promise<{ title: string; rows: Row[] } | null> {
  const index = await loadWorkspaceIndex();
  const resolve = requirementStateResolver(index, undefined, undefined);
  const nameOf = (id: string, title: string) => {
    const { control } = resolve(id);
    return control ? `${getControlLabel(control)} ${control.title}` : [id, title].filter(Boolean).join(' ');
  };
  if (p.type === 'assessmentPlan') {
    const plan = await planOf(p);
    return plan && { title: plan.metadata.title, rows: assessmentRowsOf(plan).map((r) => ({ id: r.controlId, name: nameOf(r.controlId, ''), text: r.objective })) };
  }
  const draft = await poamOf(p);
  if (!draft) return null;
  // Of a POA&M the system has already, only what changes.
  const rows = poamRowsOf(draft.poam, controlFactsOf(index)).filter((r) => !draft.about || draft.about.has(r.controlId));
  return { title: draft.poam.metadata.title, rows: rows.map((r) => ({ id: r.controlId, name: nameOf(r.controlId, r.title), text: `${t(statusKey(r.status))}: ${r.evidence}` })) };
}

/** What a new plan or POA&M will contain, before it exists. */
export function Preview({ proposal }: { proposal: DocumentProposal }) {
  const { t } = useI18n();
  return (
    <OnDemand testId="automation-preview" label={t('auto_preview')} load={() => contentOf(proposal, t)}>
      {(content) =>
        content ? (
          <>
            <p>
              <strong className="automation-text">{content.title}</strong>
            </p>
            <ol className="automation-preview" tabIndex={0} aria-label={t('auto_preview')}>
              {content.rows.map((r, i) => (
                <li key={i} data-testid="automation-preview-row" data-control-id={r.id} className="automation-text">
                  <strong>{r.name}</strong>
                  {r.text && <div>{r.text}</div>}
                </li>
              ))}
            </ol>
          </>
        ) : (
          t('auto_preview_none')
        )
      }
    </OnDemand>
  );
}
