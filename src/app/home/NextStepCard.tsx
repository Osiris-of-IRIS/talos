// The one step the homepage suggests (ADR-0081 §3). Decision IDs: ADR-0081.
import { Link } from 'react-router-dom';
import type { WorkspaceSize } from '@/data/workspaceCounts';
import { ringView, sspPostures } from '@/features/dashboard/posture';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import { useI18n } from '@/shared/i18n';
import { nextStep, type StepFacts } from './nextStep';

export function NextStepCard({ size, figures }: { size: WorkspaceSize; figures: StepFacts['figures'] }) {
  const { t } = useI18n();
  const step = nextStep({ ...size, figures });
  if (!step) return <section className="home-card home-next" aria-busy="true" />;
  const text = `home_next_${step.id}`;
  return (
    <section className="home-card home-next" data-step={step.id} data-testid="home-next-step" aria-labelledby="home-next-title">
      <div>
        <h2 id="home-next-title">{t(step.id === 'done' ? 'home_next_nothing' : 'home_next_title')}</h2>
        <p>{step.count === undefined ? t(text) : t(step.count === 1 ? `${text}_one` : text, { count: step.count })}</p>
      </div>
      <Link className="button-link home-primary" to={step.to}>
        {t(`home_next_go_${step.id}`)}
      </Link>
    </section>
  );
}

/** For the homepage without the ring, which has no figures of its own. */
export function NextStepOfWorkspace({ size, refreshKey }: { size: WorkspaceSize; refreshKey: number }) {
  const { ready, ssps, groups, coverage, assessment } = useDashboardData({ refreshKey });
  return <NextStepCard size={size} figures={ready ? ringView(sspPostures(ssps, coverage, assessment), groups).figures : null} />;
}
