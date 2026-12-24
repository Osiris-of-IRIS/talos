// Tasks of an assessment plan (ADR-0068 §3): title, type, timing, dependencies, responsible roles, subjects
// and description. Read-only without `update`. Decision IDs: ADR-0068, ADR-0047, ADR-0025, ADR-0012.
import { useId, useState } from 'react';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import {
  FREQUENCY_UNITS,
  TASK_TYPES,
  dependencyChoices,
  newTask,
  timingOf,
  withTask,
  withTiming,
  withoutTask,
  type AssessmentTask,
  type TaskTiming,
} from '@/models/assessmentTasks';
import { keptSubjectCount, withTaskSubject, type SubjectOptions } from '@/models/assessmentSubjects';
import type { Role } from '@/models/oscalBase';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';
import { SubjectList, TaskSubjectFields } from './TaskSubjects';
import { useSubjectOptions } from './useSubjectOptions';

type Update = (fn: (plan: AssessmentPlan) => AssessmentPlan) => void;
type T = ReturnType<typeof useI18n>['t'];

const EMPTY_TIMING: Record<TaskTiming['kind'], TaskTiming> = {
  none: { kind: 'none' },
  'on-date': { kind: 'on-date', date: '' },
  range: { kind: 'range', start: '', end: '' },
  frequency: { kind: 'frequency', period: 1, unit: 'months' },
};

/** A name TALOS translates, or the token as written (another tool's). */
const typeName = (t: T, type: string) => ((TASK_TYPES as readonly string[]).includes(type) ? t(`ap_task_type_${type}`) : type);
const unitName = (t: T, unit: string) => ((FREQUENCY_UNITS as readonly string[]).includes(unit) ? t(`ap_unit_${unit}`) : unit);

function timingText(t: T, timing: TaskTiming): string {
  switch (timing.kind) {
    case 'on-date':
      return timing.date;
    case 'range':
      return `${timing.start} – ${timing.end}`;
    case 'frequency':
      return t('ap_task_every', { period: String(timing.period), unit: unitName(t, timing.unit) });
    default:
      return '';
  }
}

export function TasksTab({ plan, update }: { plan: AssessmentPlan; update?: Update }) {
  const { t } = useI18n();
  const tasks = plan.tasks ?? [];
  const roles = plan.metadata.roles ?? [];
  const options = useSubjectOptions(plan);
  return (
    <div>
      {tasks.length === 0 && <EmptyTab>{t('ap_no_tasks')}</EmptyTab>}
      {update
        ? tasks.map((task) => <TaskEditor key={task.uuid} task={task} tasks={tasks} roles={roles} options={options} update={update} />)
        : tasks.map((task) => <TaskView key={task.uuid} task={task} tasks={tasks} roles={roles} options={options} />)}
      {update && (
        <button
          type="button"
          data-testid="ap-task-add"
          onClick={() => update((p) => withTask(p, newTask(t('ap_task_default_title', { n: String((p.tasks ?? []).length + 1) }))))}
        >
          <Icon name="add" /> {t('ap_task_add')}
        </button>
      )}
    </div>
  );
}

interface TaskProps {
  task: AssessmentTask;
  tasks: readonly AssessmentTask[];
  roles: readonly Role[];
  options: SubjectOptions | null;
}

function TaskView({ task, tasks, roles, options }: TaskProps) {
  const { t } = useI18n();
  const after = (task.dependencies ?? []).map((d) => tasks.find((x) => x.uuid === d.taskUuid)?.title ?? d.taskUuid);
  const responsible = (task.responsibleRoles ?? []).map((r) => roles.find((x) => x.id === r.roleId)?.title ?? r.roleId);
  const facts = [
    [t('ap_task_timing'), timingText(t, timingOf(task))],
    [t('ap_task_after'), after.join(', ')],
    [t('ap_task_roles'), responsible.join(', ')],
  ].filter(([, value]) => value);
  return (
    <section className="collapsible-section ap-task" data-testid="ap-task-view">
      <h3>
        <MarkupView value={task.title} label={t('ap_task_title')} /> <small>{typeName(t, task.type)}</small>
      </h3>
      {facts.map(([label, value]) => (
        <p key={label}>
          {label} {value}
        </p>
      ))}
      <p>
        {t('ap_task_subjects')}{' '}
        {task.subjects?.length ? <SubjectList subjects={task.subjects} options={options} /> : <small>{t('ap_task_subjects_none')}</small>}
      </p>
      <MarkupView value={task.description} multiline label={t('common_description')} />
      <KeptParts task={task} />
    </section>
  );
}

/** Says what the task holds that TALOS neither shows nor edits. */
function KeptParts({ task }: { task: AssessmentTask }) {
  const { t } = useI18n();
  const count = (task.tasks?.length ?? 0) + (task.associatedActivities?.length ?? 0) + keptSubjectCount(task.subjects);
  return count > 0 ? <small>{t('ap_task_kept', { count: String(count) })}</small> : null;
}

function TaskEditor({ task, tasks, roles, options, update }: TaskProps & { update: Update }) {
  const { t } = useI18n();
  const ids = useId();
  // An incomplete timing is not in the document yet; it is kept here while it is being entered.
  const [timing, setTiming] = useState<TaskTiming>(() => timingOf(task));
  const change = (patch: Partial<AssessmentTask>) => update((p) => withTask(p, { ...task, ...patch }));
  const changeTiming = (next: TaskTiming) => {
    setTiming(next);
    update((p) => withTask(p, withTiming(task, next)));
  };
  const types = [...new Set<string>([...TASK_TYPES, task.type])];
  const choices = dependencyChoices(tasks, task.uuid);
  const dependsOn = (uuid: string) => (task.dependencies ?? []).some((d) => d.taskUuid === uuid);
  const hasRole = (id: string) => (task.responsibleRoles ?? []).some((r) => r.roleId === id);
  return (
    <section className="collapsible-section ap-task" data-testid="ap-task">
      <div className="fields fields--bar">
        <Field label={t('ap_task_title')}>
          <input data-testid="ap-task-title" value={task.title} onChange={(e) => change({ title: e.target.value })} />
        </Field>
        <Field label={t('ap_task_type')} oscal="field_task_type">
          <select data-testid="ap-task-type" value={task.type} onChange={(e) => change({ type: e.target.value })}>
            {types.map((x) => (
              <option key={x} value={x}>
                {typeName(t, x)}
              </option>
            ))}
          </select>
        </Field>
        <IconButton icon="delete" label={t('ap_task_remove_aria', { title: task.title })} data-testid="ap-task-remove"
          onClick={() => update((p) => withoutTask(p, task.uuid))} />
      </div>
      <div className="fields fields--bar">
        <Field label={t('ap_task_timing')}>
          <select
            data-testid="ap-task-timing"
            value={timing.kind}
            onChange={(e) => changeTiming(EMPTY_TIMING[e.target.value as TaskTiming['kind']])}
          >
            {(Object.keys(EMPTY_TIMING) as TaskTiming['kind'][]).map((kind) => (
              <option key={kind} value={kind}>
                {t(`ap_timing_${kind}`)}
              </option>
            ))}
          </select>
        </Field>
        <TimingFields timing={timing} onChange={changeTiming} />
      </div>
      {choices.length > 0 && (
        <div className="choices">
          <strong>{t('ap_task_after')}</strong>
          {choices.map((c) => (
            <label key={c.uuid} className="ap-task-choice">
              <input
                type="checkbox"
                data-testid="ap-task-dependency"
                checked={dependsOn(c.uuid)}
                onChange={(e) =>
                  change({
                    dependencies: e.target.checked
                      ? [...(task.dependencies ?? []), { taskUuid: c.uuid }]
                      : task.dependencies?.filter((d) => d.taskUuid !== c.uuid),
                  })
                }
              />{' '}
              {c.title}
            </label>
          ))}
        </div>
      )}
      <div role="group" aria-labelledby={`${ids}-roles`} aria-describedby={`${ids}-roles-hint`} className="choices">
        <strong id={`${ids}-roles`}>{t('ap_task_roles')}</strong>
        {roles.map((r) => (
          <label key={r.id} className="ap-task-choice">
            <input
              type="checkbox"
              data-testid={`ap-task-role-${r.id}`}
              checked={hasRole(r.id)}
              onChange={(e) =>
                change({
                  responsibleRoles: e.target.checked
                    ? [...(task.responsibleRoles ?? []), { roleId: r.id }]
                    : task.responsibleRoles?.filter((x) => x.roleId !== r.id),
                })
              }
            />{' '}
            {r.title || r.id}
          </label>
        ))}{' '}
        <small id={`${ids}-roles-hint`}>{t('ap_task_roles_hint')}</small>
      </div>
      <TaskSubjectFields
        title={task.title}
        subjects={task.subjects}
        options={options}
        onChange={(type, next) => update((p) => withTaskSubject(p, task.uuid, type, next))}
      />
      <MarkupEditor
        rows={2}
        value={task.description ?? ''}
        dataTestId="ap-task-description"
        ariaLabel={`${t('common_description')} ${task.title}`}
        onChange={(description) => change({ description })}
      />
      <KeptParts task={task} />
    </section>
  );
}

function TimingFields({ timing, onChange }: { timing: TaskTiming; onChange: (t: TaskTiming) => void }) {
  const { t } = useI18n();
  const date = (label: string, testId: string, value: string, set: (v: string) => void) => (
    <input type="date" aria-label={label} data-testid={testId} value={value} onChange={(e) => set(e.target.value)} />
  );
  switch (timing.kind) {
    case 'on-date':
      return date(t('ap_timing_on-date'), 'ap-task-date', timing.date, (d) => onChange({ ...timing, date: d }));
    case 'range':
      return (
        <>
          {date(t('ap_task_start'), 'ap-task-start', timing.start, (start) => onChange({ ...timing, start }))} –{' '}
          {date(t('ap_task_end'), 'ap-task-end', timing.end, (end) => onChange({ ...timing, end }))}
          {timing.start && timing.end && timing.start > timing.end && <span role="alert"> <Icon name="warning" /> {t('ap_task_range_error')}</span>}
        </>
      );
    case 'frequency':
      return (
        <>
          <input
            type="number"
            min={1}
            aria-label={t('ap_task_period')}
            data-testid="ap-task-period"
            value={timing.period || ''}
            onChange={(e) => onChange({ ...timing, period: Number(e.target.value) })}
          />{' '}
          <select
            aria-label={t('ap_task_unit')}
            data-testid="ap-task-unit"
            value={timing.unit}
            onChange={(e) => onChange({ ...timing, unit: e.target.value })}
          >
            {FREQUENCY_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`ap_unit_${u}`)}
              </option>
            ))}
          </select>
        </>
      );
    default:
      return null;
  }
}
