// The threats behind Risk Coverage: how many SSPs cover each how far, the worst first, and the way to its controls in every
// catalog that has some, and to those of each SSP. Decision IDs: ADR-0035 §4a/§4b, ADR-0097 §10, ADR-0079.
import { Link } from 'react-router-dom';
import { catalogControlsPath, sspControlsPath } from '@/features/shared/controlFilter/catalogControlsPath';
import './threatTable.css';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { useI18n } from '@/shared/i18n';
import { Popover } from '@/shared/Popover';
import { RISK_BUCKET_LABEL_KEY, type RiskBucket, type ThreatCoverage } from './riskCoverage';

/** Whether a threat has controls at all is the same for every SSP; the last column says it. */
const STATES: readonly RiskBucket[] = ['uncovered', 'partial', 'baseline', 'full'];

export function ThreatTable({ rows }: { rows: readonly ThreatCoverage[] }) {
  const { t } = useI18n();
  const columns = {
    threat: t('dashboard_threat_col'),
    controls: t('tab_controls'),
    catalogs: t('dashboard_threat_col_catalogs'),
  };
  return (
    <>
      <p>{t('dashboard_threat_desc')}</p>
      <StackableTable compact="named" testId="dashboard-threat-table" columns={[columns.threat, columns.controls, ...STATES.map((s) => t(RISK_BUCKET_LABEL_KEY[s])), columns.catalogs]}>
        {rows.map((row) => {
          const name = `${row.id} ${row.title}`.trim();
          return (
            <StackRow key={row.id} data-testid="dashboard-threat-row">
              <StackCell label={columns.threat}>{name}</StackCell>
              <StackCell label={columns.controls}><span data-testid="dashboard-threat-controls">{row.controls}</span></StackCell>
              {STATES.map((state) => (
                <StackCell key={state} label={t(RISK_BUCKET_LABEL_KEY[state])}>
                  {row.ssps[state] === 0 ? 0 : (
                    <Popover
                      name="threat-ssps"
                      label={row.ssps[state]}
                      spoken={t('dashboard_threat_ssps_aria', { count: row.ssps[state], threat: name, state: t(RISK_BUCKET_LABEL_KEY[state]) })}
                    >
                      {() => (
                        <ul className="threat-ssps">
                          {row.systems[state].map(({ uuid, title }) => (
                            <li key={uuid}><Link to={sspControlsPath(uuid, { threats: [row.id] })}>{title}</Link></li>
                          ))}
                        </ul>
                      )}
                    </Popover>
                  )}
                </StackCell>
              ))}
              <StackCell label={columns.catalogs}>
                {row.catalogs.length === 0 && t(RISK_BUCKET_LABEL_KEY.unmapped)}
                {row.catalogs.map(({ uuid, title }) => (
                  <div key={uuid}>
                    <Link to={catalogControlsPath(uuid, { threats: [row.id] })} aria-label={t('dashboard_threat_link_aria', { catalog: title, threat: name })}>
                      {title}
                    </Link>
                  </div>
                ))}
              </StackCell>
            </StackRow>
          );
        })}
      </StackableTable>
    </>
  );
}
