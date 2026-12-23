// The workflow in three steps with every feature in the one it belongs to (ADR-0081 §1). `compact`: below something that
// matters more. `expert`: with the OSCAL layers and what each feature is for (ADR-0066).
// Decision IDs: ADR-0081, ADR-0010, ADR-0011, ADR-0026, ADR-0066.
import { Link } from 'react-router-dom';
import type { WorkspaceSize } from '@/data/workspaceCounts';
import { useI18n } from '@/shared/i18n';
import { navigationGroups, type Feature } from '../navigation';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  size: WorkspaceSize;
  compact: boolean;
  expert: boolean;
  /** Whether the dashboard is offered: not where the page leads there already. */
  overview: boolean;
}

export function Workflow({ size: { counts, assets }, compact, expert, overview: withOverview }: Props) {
  const { t } = useI18n();
  const countOf = ({ counts: what }: Feature) => (what === 'assets' ? assets : what ? (counts[what] ?? 0) : undefined);
  const [overview, ...steps] = navigationGroups(assets > 0);
  return (
    <section className="home-workflow" data-compact={compact} aria-labelledby="home-workflow-title">
      <h2 id="home-workflow-title">{t('home_workflow_title')}</h2>
      <ol className="home-stages">
        {steps.map((group) => (
          <li key={group.layer} className="home-card home-stage" data-testid="home-stage" data-layer={group.layer}>
            <span className="home-medal" aria-hidden="true">
              {group.step}
            </span>
            <h3>{t(group.titleKey)}</h3>
            {expert && <small className="home-layer">OSCAL: {t(`landing_layer_${group.layer.toLowerCase()}`)}</small>}
            <p>{t(group.descriptionKey)}</p>
            <ul className="home-features icon-feature">
              {group.features.map((f) => {
                const count = countOf(f);
                return (
                  <li key={f.path}>
                    <Link to={f.path}>
                      <Icon name={f.icon} />
                      <span>{t(f.titleKey)}</span>
                      {count !== undefined && (
                        <b data-empty={count === 0}>
                          {count}
                          <span className="sr-only"> {t('home_in_workspace')}</span>
                        </b>
                      )}
                    </Link>
                    {expert && !compact && <small>{t(f.descriptionKey)}</small>}
                  </li>
                );
              })}
            </ul>
            <ul className="home-actions">
              {group.actions.map((a) => (
                <li key={a.path}>
                  {a.disabledKey ? (
                    <span data-testid="home-action-disabled" className="home-action-disabled">
                      {t(a.actionKey)} <small>{t(`document_type_${a.creates}`)}</small> <small>{t(a.disabledKey)}</small>
                    </span>
                  ) : (
                    <Link to={a.path}>
                      {t(a.actionKey)} <small>{t(`document_type_${a.creates}`)}</small>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {withOverview && overview!.features.map((f) => (
        <Link key={f.path} className="home-card home-overview icon-feature" to={f.path}>
          <Icon name={f.icon} />
          <span>
            <strong>{t(f.titleKey)}</strong> <small>{t(overview!.descriptionKey)}</small>
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      ))}
    </section>
  );
}
