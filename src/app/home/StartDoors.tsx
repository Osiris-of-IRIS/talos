// The two ways into an empty workspace: look around with the example, or set up the own organization. Decision IDs: ADR-0081.
import { Link } from 'react-router-dom';
import { useEnvironmentActions } from '@/features/assets/useEnvironmentActions';
import { FaqHint } from '@/features/faq/FaqHint';
import { useI18n } from '@/shared/i18n';

export function StartDoors({ onStart }: { onStart: () => void }) {
  const { t } = useI18n();
  const { loadExample, busy } = useEnvironmentActions();
  return (
    <>
      <div className="home-doors">
        <section className="home-card home-door" data-door="look">
          <h2>{t('home_look_title')}</h2>
          <p>{t('home_look_desc')}</p>
          <div className="home-door-foot">
            <button
              type="button"
              className="home-primary"
              data-testid="home-start-example"
              disabled={busy}
              onClick={() => {
                onStart();
                void loadExample('merge', true);
              }}
            >
              {t(busy ? 'common_loading' : 'home_look_button')}
            </button>
            <small>{t('home_look_note')}</small>
          </div>
        </section>
        <section className="home-card home-door" data-door="own" data-testid="home-start-own">
          <h2>{t('home_own_title')}</h2>
          <ol className="home-own-steps">
            <li>
              <Link to="/library">{t('home_setup_library')}</Link>
            </li>
            <li>
              <Link to="/assets">{t('home_setup_assets')}</Link>
            </li>
            <li>
              {t('home_setup_ssps')}, <Link to="/ssps">{t('home_own_upload')}</Link>
            </li>
          </ol>
        </section>
      </div>
      <p>
        <FaqHint about="data-where" />
      </p>
    </>
  );
}
