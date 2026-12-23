// The way to the first SSP, in three steps with a tick for what is done. Decision IDs: ADR-0081.
import { Link } from 'react-router-dom';
import type { WorkspaceSize } from '@/data/workspaceCounts';
import { useI18n } from '@/shared/i18n';

export function SetupSteps({ size: { counts, assets } }: { size: WorkspaceSize }) {
  const { t } = useI18n();
  const steps = [
    { key: 'home_setup_library', to: '/library', done: Boolean(counts.catalog || counts.profile) },
    { key: 'home_setup_assets', to: '/assets', done: assets > 0 },
    // Needs the assets; an SSP can also be uploaded or written.
    { key: 'home_setup_ssps', to: assets > 0 ? '/bootstrap' : '/ssps', done: false },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <section className="home-card home-setup" aria-labelledby="home-setup-title">
      <h2 id="home-setup-title">{t('home_setup_title')}</h2>
      <ol>
        {steps.map(({ key, to, done }, i) => (
          <li
            key={key}
            data-testid="home-setup-step"
            data-state={done ? 'done' : i === next ? 'next' : 'open'}
            aria-current={i === next ? 'step' : undefined}
          >
            <span className="home-medal" aria-hidden="true">
              {done ? '✓' : i + 1}
            </span>
            <span>
              <Link to={to}>{t(key)}</Link>
              {done && <small> {t('home_setup_done')}</small>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
