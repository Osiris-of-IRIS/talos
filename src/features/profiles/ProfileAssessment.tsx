// A control's assessment information on a profile's Modify tab (ADR-0068 §2): what a new plan would
// use and where it comes from. An edit makes all of it the profile's own; "Use the source's again"
// drops that. Decision IDs: ADR-0068, ADR-0057, ADR-0047.
import { useI18n } from '@/shared/i18n';
import {
  AssessmentMethodsField,
  AssessmentObjectiveField,
  AssessmentSourceBadge,
} from '@/features/shared/assessment/AssessmentFields';
import { effectiveAssessmentParts } from '@/data/assessmentPlanGeneration';
import { ownAssessmentParts, withOwnAssessmentParts, withoutOwnAssessmentParts } from '@/models/assessmentParts';
import type { Control, Part } from '@/models/control';
import type { Profile } from '@/models/profile';
import { getReadableId } from '@/models/readableId';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  profile: Profile;
  /** The control as this profile makes it, as it comes in, and as in its catalog. */
  tailored: Control;
  imported: Control;
  catalog: Control | undefined;
  /** Absent on the read page. */
  update?: (fn: (p: Profile) => Profile) => void;
}

export function ProfileAssessment({ profile, tailored, imported, catalog, update }: Props) {
  const { t } = useI18n();
  const own = ownAssessmentParts(profile, imported.id);
  const effective = effectiveAssessmentParts(tailored, catalog);
  // While editing, show exactly what this profile says; a plan fills in a missing method.
  const parts = own.length > 0 && update ? own : effective.parts;
  const field = {
    controlId: imported.id,
    name: getReadableId(imported),
    parts,
    onChange: update && ((next: Part[]) => update((p) => withOwnAssessmentParts(p, imported, catalog, next))),
  };
  return (
    <section data-testid="modify-assessment" className="modify-assessment">
      <h4>
        {t('modify_assessment_heading')} <AssessmentSourceBadge source={own.length > 0 ? 'own' : effective.source} />
      </h4>
      <AssessmentObjectiveField {...field} />
      <AssessmentMethodsField {...field} />
      {update && own.length > 0 && (
        <button
          type="button"
          data-testid="modify-assessment-reset"
          onClick={() => update((p) => withoutOwnAssessmentParts(p, imported, catalog))}
        >
          <Icon name="reset" /> {t('modify_assessment_reset')}
        </button>
      )}
    </section>
  );
}
