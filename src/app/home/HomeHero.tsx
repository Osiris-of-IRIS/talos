// The banner of the homepage: Talos over his island in an empty workspace, a slim bronze frieze once there is work to do.
// Decision IDs: ADR-0081, ADR-0020, ADR-0029.
import { useId } from 'react';
import { useI18n } from '@/shared/i18n';
import { heroBackgroundUrl } from '../heroBackground';

/** A Greek key, the border of Cretan and Greek friezes. */
function Meander() {
  const id = useId();
  return (
    <svg className="home-meander" aria-hidden="true">
      <defs>
        <pattern id={id} width="24" height="16" patternUnits="userSpaceOnUse">
          <path d="M 0 14.5 H 20 V 2 H 6 V 9.5 H 13 V 6 M 20 14.5 H 24" />
        </pattern>
      </defs>
      <rect width="100%" height="16" fill={`url(#${id})`} />
    </svg>
  );
}

export function HomeHero({ large }: { large: boolean }) {
  const { t } = useI18n();
  return (
    <header
      className="landing-hero"
      data-testid="landing-hero"
      data-large={large}
      style={large ? { backgroundImage: `url(${heroBackgroundUrl()})` } : undefined}
    >
      <div>
        <h1>{t('app_title')}</h1>
        <p className="landing-tagline">{t('app_tagline')}</p>
      </div>
      {!large && <Meander />}
    </header>
  );
}
