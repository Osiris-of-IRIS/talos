// The findings of one BSI rules check as a searchable, filterable list of coloured cards (ADR-0061 §5):
// used by the dialog after an import and by the "BSI rules" tab of the detail pages. The colour follows
// the kind of finding, which every card also names. BSI's messages are English and shown as they are.
// Decision IDs: ADR-0061, ADR-0010, ADR-0012.
import { useMemo, useState } from 'react';
import { BSI_FINDING_KINDS, type BsiCheck, type BsiFinding, type BsiFindingKind } from '@/models/bsiFindings';
import { formatVersionDate } from '@/models/publishedVersion';
import { fieldLabel, formatPath } from '@/shared/complianceMessages';
import { useI18n } from '@/shared/i18n';
import './bsiRules.css';

const STEP = 50;

/** The first field below the document root ("metadata", "components"); '' for the document itself. */
function sectionOf(finding: BsiFinding): string {
  const first = finding.path[0];
  return first && 'key' in first ? first.key : '';
}

export function FindingsPanel({ check }: { check: BsiCheck }) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [kinds, setKinds] = useState<ReadonlySet<BsiFindingKind>>(new Set());
  const [section, setSection] = useState<string | null>(null);
  const [limit, setLimit] = useState(STEP);
  const { findings } = check;

  const items = useMemo(
    () =>
      findings.map((finding) => {
        const place = formatPath(t, finding.path);
        return {
          finding,
          place,
          section: sectionOf(finding),
          text: [finding.message, finding.value ?? '', place, finding.pointer].join('\n').toLowerCase(),
        };
      }),
    [findings, t],
  );
  const sections = [...new Set(items.map((i) => i.section))];
  const needle = query.trim().toLowerCase();
  const matches = items.filter(
    (i) =>
      (kinds.size === 0 || kinds.has(i.finding.kind)) &&
      (section === null || i.section === section) &&
      i.text.includes(needle),
  );

  /** Every change of search or filter starts again at the top of the list. */
  function narrow(change: () => void) {
    change();
    setLimit(STEP);
  }
  function toggle(kind: BsiFindingKind) {
    const next = new Set(kinds);
    if (!next.delete(kind)) next.add(kind);
    narrow(() => setKinds(next));
  }
  function reset() {
    narrow(() => {
      setQuery('');
      setKinds(new Set());
      setSection(null);
    });
  }

  return (
    <section className="findings" data-testid="findings-panel">
      <p>
        <small data-testid="findings-meta">
          {t(check.overlaySource === 'live' ? 'bsi_rules_meta_live' : 'bsi_rules_meta_bundled', {
            date: formatVersionDate(check.checkedAt, language),
            version: check.overlayVersion,
          })}
        </small>
      </p>
      {findings.length === 0 ? (
        <p data-testid="findings-none">✓ {t('bsi_rules_none')}</p>
      ) : (
        <>
          <div className="findings-controls">
            <input
              type="search"
              data-testid="findings-search"
              aria-label={t('bsi_rules_search')}
              placeholder={t('bsi_rules_search')}
              value={query}
              onChange={(e) => narrow(() => setQuery(e.target.value))}
            />
            {sections.length > 1 && (
              <select
                data-testid="findings-section"
                aria-label={t('bsi_rules_section')}
                value={section ?? '*'}
                onChange={(e) => narrow(() => setSection(e.target.value === '*' ? null : e.target.value))}
              >
                <option value="*">{t('bsi_rules_section_all')}</option>
                {sections.map((s) => (
                  <option key={s} value={s}>
                    {s ? fieldLabel(t, s) : t('compliance_path_document')}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="findings-controls" role="group" aria-label={t('bsi_rules_kinds')}>
            {BSI_FINDING_KINDS.map((kind) => {
              const count = findings.filter((f) => f.kind === kind).length;
              return count === 0 ? null : (
                <button
                  key={kind}
                  type="button"
                  className="finding-kind"
                  data-kind={kind}
                  data-testid={`findings-kind-${kind}`}
                  aria-pressed={kinds.has(kind)}
                  onClick={() => toggle(kind)}
                >
                  {t(`bsi_rules_kind_${kind}`)} ({count})
                </button>
              );
            })}
          </div>
          <p>
            <small data-testid="findings-count" role="status">
              {t('bsi_rules_count', { shown: matches.length, total: findings.length })}
            </small>{' '}
            {matches.length < findings.length && (
              <button type="button" data-testid="findings-reset" onClick={reset}>
                {t('bsi_rules_reset')}
              </button>
            )}
          </p>
          {matches.length === 0 && <p data-testid="findings-no-match">{t('bsi_rules_no_match')}</p>}
          <ul className="findings-list">
            {matches.slice(0, limit).map(({ finding, place }) => (
              <li
                key={`${finding.pointer} ${finding.message}`}
                className="finding-card"
                data-testid="finding-card"
                data-kind={finding.kind}
                title={finding.pointer}
              >
                <p className="finding-head">
                  <span className="finding-kind" data-kind={finding.kind}>
                    {t(`bsi_rules_kind_${finding.kind}`)}
                  </span>{' '}
                  <strong>{place}</strong>
                </p>
                <p lang="en">{finding.message}</p>
                {finding.value !== undefined && (
                  <p>
                    <small>
                      {t('bsi_rules_value')} <code>{finding.value}</code>
                    </small>
                  </p>
                )}
              </li>
            ))}
          </ul>
          {matches.length > limit && (
            <button type="button" data-testid="findings-more" onClick={() => setLimit(limit + STEP)}>
              {t('bsi_rules_more', { count: Math.min(STEP, matches.length - limit) })}
            </button>
          )}
        </>
      )}
    </section>
  );
}
