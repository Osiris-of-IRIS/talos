// What a task, or the whole plan, looks at (ADR-0068 §3): components and inventory items by name. One the
// SSP no longer has is marked; in a task it can be unchecked. Decision IDs: ADR-0068, ADR-0012.
import type { AssessmentSubject } from '@/models/assessmentPlan';
import {
  SUBJECT_TYPES,
  subjectChoice,
  type SubjectChange,
  type SubjectOptions,
  type SubjectType,
} from '@/models/assessmentSubjects';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

/** The chosen subjects of a type that the SSP does not have; none while the SSP is unknown. */
const missingOf = (options: SubjectOptions | null, type: SubjectType, uuids: readonly string[]) =>
  options ? uuids.filter((u) => !options[type].some((o) => o.uuid === u)) : [];

export function SubjectList({
  subjects,
  options,
}: {
  subjects: readonly AssessmentSubject[];
  options: SubjectOptions | null;
}) {
  const { t } = useI18n();
  const parts = SUBJECT_TYPES.flatMap((type) => {
    const { all, uuids } = subjectChoice(subjects, type);
    if (all) return [<span key={type}>{t(`ap_subject_all_${type}`)}</span>];
    const missing = missingOf(options, type, uuids);
    return uuids.map((uuid) =>
      missing.includes(uuid) ? (
        <span key={uuid} data-testid="ap-subject-missing">
          <Icon name="warning" /> {t('ap_subject_missing', { uuid })}
        </span>
      ) : (
        <span key={uuid}>{options?.[type].find((o) => o.uuid === uuid)?.name ?? uuid}</span>
      ),
    );
  });
  return parts.map((part, i) => [i > 0 ? ', ' : '', part]);
}

interface FieldsProps {
  title: string;
  subjects: readonly AssessmentSubject[] | undefined;
  options: SubjectOptions | null;
  onChange: (type: SubjectType, change: SubjectChange) => void;
}

export function TaskSubjectFields({ title, subjects, options, onChange }: FieldsProps) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t('ap_task_subjects_aria', { title })}>
      {t('ap_task_subjects')} {!subjects?.length && <small>{t('ap_task_subjects_none')}</small>}
      {SUBJECT_TYPES.map((type) => {
        const { all, uuids } = subjectChoice(subjects, type);
        const known = options?.[type] ?? [];
        if (known.length === 0 && uuids.length === 0 && !all) return null;
        const box = (uuid: string) => (
          <input
            type="checkbox"
            data-testid="ap-task-subject"
            checked={uuids.includes(uuid)}
            onChange={(e) => onChange(type, { uuid, on: e.target.checked })}
          />
        );
        return (
          <p key={type}>
            <label className="ap-task-choice">
              <input
                type="checkbox"
                data-testid={`ap-task-all-${type}`}
                checked={all}
                onChange={(e) => onChange(type, { all: e.target.checked })}
              />{' '}
              <strong>{t(`ap_subject_all_${type}`)}</strong>
            </label>
            {!all &&
              known.map((o) => (
                <label key={o.uuid} className="ap-task-choice">
                  {box(o.uuid)} {o.name}
                </label>
              ))}
            {!all &&
              missingOf(options, type, uuids).map((uuid) => (
                <label key={uuid} className="ap-task-choice" data-testid="ap-subject-missing">
                  {box(uuid)} <Icon name="warning" /> {t('ap_subject_missing', { uuid })}
                </label>
              ))}
          </p>
        );
      })}
    </div>
  );
}
