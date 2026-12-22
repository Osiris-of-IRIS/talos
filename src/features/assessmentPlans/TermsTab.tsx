// Terms and conditions of an assessment plan (ADR-0068 §3): one kind and text per entry. Read-only
// without `update`. Decision IDs: ADR-0068, ADR-0047, ADR-0025, ADR-0012.
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { TERM_NAMES, newTerm, withTerm, withoutTerm } from '@/models/assessmentTasks';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';

interface Props {
  plan: AssessmentPlan;
  update?: (fn: (plan: AssessmentPlan) => AssessmentPlan) => void;
}

export function TermsTab({ plan, update }: Props) {
  const { t } = useI18n();
  const terms = plan.termsAndConditions?.parts ?? [];
  const kind = (name: string) => ((TERM_NAMES as readonly string[]).includes(name) ? t(`ap_term_${name}`) : name);
  return (
    <div>
      {terms.length === 0 && <EmptyTab>{t('ap_no_terms')}</EmptyTab>}
      {terms.map((term, i) =>
        update ? (
          <section key={term.uuid ?? i} className="collapsible-section ap-task" data-testid="ap-term">
            <p>
              <label>
                {t('ap_term_kind')}{' '}
                <select
                  data-testid="ap-term-name"
                  value={term.name}
                  onChange={(e) => update((p) => withTerm(p, { ...term, name: e.target.value }, i))}
                >
                  {[...new Set<string>([...TERM_NAMES, term.name])].map((name) => (
                    <option key={name} value={name}>
                      {kind(name)}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <button
                type="button"
                data-testid="ap-term-remove"
                aria-label={t('ap_term_remove_aria', { kind: kind(term.name) })}
                onClick={() => update((p) => withoutTerm(p, i))}
              >
                🗑️
              </button>
            </p>
            <MarkupEditor
              rows={3}
              value={term.prose ?? ''}
              dataTestId="ap-term-text"
              ariaLabel={kind(term.name)}
              onChange={(prose) => update((p) => withTerm(p, { ...term, prose }, i))}
            />
          </section>
        ) : (
          <section key={term.uuid ?? i} className="collapsible-section ap-task" data-testid="ap-term-view">
            <h3>{term.title ? <MarkupView value={term.title} /> : kind(term.name)}</h3>
            <MarkupView value={term.prose} multiline label={kind(term.name)} />
          </section>
        ),
      )}
      {update && (
        <button type="button" data-testid="ap-term-add" onClick={() => update((p) => withTerm(p, newTerm(TERM_NAMES[0])))}>
          ➕ {t('ap_term_add')}
        </button>
      )}
    </div>
  );
}
