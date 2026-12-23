// Where to look first after the example was loaded: the dashboard, and the starchart once BSI's catalog is there.
// Decision IDs: ADR-0081, ADR-0080.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { EnvironmentStatus } from '@/features/assets/EnvironmentStatus';
import { useEnvironmentStore } from '@/features/assets/environmentStore';
import { StarchartLink } from '@/features/starchart/StarchartLink';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

/** `focus`: the button that was clicked is gone, so the focus goes on here. */
export function Tour({ focus }: { focus: boolean }) {
  const { t } = useI18n();
  const box = useRef<HTMLElement>(null);
  const results = useEnvironmentStore((s) => s.results);
  useEffect(() => {
    if (focus) box.current?.focus();
  }, [focus]);
  const uuidsOf = (type: 'catalog' | 'mappingCollection') => results.flatMap((r) => (r.ref.type === type && r.uuid ? [r.uuid] : []));
  const [catalogs, mappings] = [uuidsOf('catalog'), uuidsOf('mappingCollection')];
  return (
    <section className="home-card home-tour" ref={box} tabIndex={-1} aria-labelledby="home-tour-title" data-testid="home-tour">
      <div>
        <h2 id="home-tour-title">{t('home_tour_title')}</h2>
        <p>{t('home_tour_desc')}</p>
      </div>
      <div className="home-tour-links">
        <Link className="button-link home-primary" to="/dashboard" data-testid="home-tour-dashboard">
          <Icon name="dashboard" /> {t('home_tour_dashboard')}
        </Link>
        {catalogs.length > 0 && (
          // A mapping brings its catalogs along; without one the catalog is shown alone.
          <StarchartLink mappings={mappings} {...(mappings.length === 0 ? { documents: catalogs } : {})} from={t('app_title')}>
            {t('home_tour_starchart')}
          </StarchartLink>
        )}
      </div>
      <EnvironmentStatus />
    </section>
  );
}
