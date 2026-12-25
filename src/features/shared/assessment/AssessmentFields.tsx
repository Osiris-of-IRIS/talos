// The fields for assessment information — objective, methods with instruction and objects — shared by
// assessment plans, a profile's Modify tab and assessment results (ADR-0068 §1). They show and edit a
// control's parts; without `onChange` they are read-only. Texts are OSCAL markup: instruction and
// objects open on demand, so a table of a thousand controls stays light.
// Decision IDs: ADR-0068, ADR-0057, ADR-0025, ADR-0012.
import { useState } from 'react';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import type { Part } from '@/models/control';
import { ASSESSMENT_METHODS, objectiveProse } from '@/models/assessmentObjectives';
import { methodEntries, withMethod, withMethodText, withObjectiveText, type MethodEntry } from '@/models/assessmentParts';
import { Icon } from '@/shared/icon/Icon';
import { useMethodLabel } from './useMethodLabel';

interface FieldProps {
  controlId: string;
  /** The control's readable name, for screen readers. */
  name: string;
  parts: readonly Part[];
  onChange?: (parts: Part[]) => void;
}

export function AssessmentObjectiveField({ controlId, name, parts, onChange }: FieldProps) {
  const { t } = useI18n();
  const text = objectiveProse(parts);
  if (!onChange) return <MarkupView value={text} label={t('ap_col_objective')} />;
  return (
    <textarea
      aria-label={t('ap_objective_aria', { control: name })}
      data-testid="ap-objective-input"
      value={text}
      rows={3}
      onChange={(e) => onChange(withObjectiveText(parts, e.target.value, controlId))}
    />
  );
}

/** How something was really found out; a method TALOS does not know stays (ADR-0058 §2a). */
export function MethodsUsed({ name, used, onChange }: { name: string; used: readonly string[]; onChange: (methods: string[]) => void }) {
  const { t } = useI18n();
  const label = useMethodLabel();
  const known = used.filter((m) => m !== 'UNKNOWN');
  return (
    <fieldset className="ap-methods" data-testid="ar-methods" aria-label={t('ar_methods_aria', { control: name })}>
      {[...new Set([...ASSESSMENT_METHODS, ...known])].map((method) => (
        <label key={method}>
          <input type="checkbox" checked={known.includes(method)} onChange={() => onChange(known.includes(method) ? known.filter((m) => m !== method) : [...known, method])} /> {label(method)}
        </label>
      ))}
    </fieldset>
  );
}

export function AssessmentMethodsField({ controlId, name, parts, onChange }: FieldProps) {
  const { t } = useI18n();
  const label = useMethodLabel();
  const [open, setOpen] = useState(false);
  const entries = methodEntries(parts);
  if (!onChange) {
    return (
      <ul className="ap-methods" data-testid="ap-methods">
        {entries.map((e) => (
          <li key={e.index}>
            {label(e.method)}
            <MethodText label={t('ap_instruction')} value={e.instruction} />
            <MethodText label={t('ap_objects')} value={e.objects} />
          </li>
        ))}
      </ul>
    );
  }
  const written = entries.some((e) => e.instruction || e.objects);
  return (
    <div>
      {ASSESSMENT_METHODS.map((m) => (
        <label key={m} className="ap-method">
          <input
            type="checkbox"
            data-testid={`ap-method-${m.toLowerCase()}`}
            checked={entries.some((e) => e.method === m)}
            onChange={(e) => onChange(withMethod(parts, m, e.target.checked, controlId))}
          />{' '}
          {label(m)}
        </label>
      ))}
      {entries.length > 0 && (
        <button
          type="button"
          data-testid="ap-method-details"
          aria-expanded={open}
          aria-label={t('ap_method_details_aria', { control: name })}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? '▾' : '▸'} {t('ap_method_details')}
          {written && <Icon name="edit" />}
        </button>
      )}
      {open &&
        entries.map((e: MethodEntry) => (
          <fieldset key={e.index} data-testid="ap-method-texts">
            <legend>{label(e.method)}</legend>
            {(['instruction', 'objects'] as const).map((field) => (
              <div key={field}>
                {t(`ap_${field}`)}
                <MarkupEditor
                  rows={2}
                  value={e[field]}
                  dataTestId={`ap-${field}`}
                  ariaLabel={`${t(`ap_${field}`)} ${label(e.method)}, ${name}`}
                  onChange={(text) => onChange(withMethodText(parts, e.index, { [field]: text }))}
                />
              </div>
            ))}
          </fieldset>
        ))}
    </div>
  );
}

function MethodText({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <small>{label}</small> <MarkupView value={value} label={label} />
    </div>
  );
}

/** Where the information comes from. `own`: written in the profile being shown. */
export function AssessmentSourceBadge({ source }: { source: 'manual' | 'own' | 'profile' | 'catalog' | 'generated' }) {
  const { t } = useI18n();
  return (
    <span className={`ap-source ap-source--${source}`} title={t(`ap_source_${source}_hint`)} data-testid="ap-source">
      {t(`ap_source_${source}`)}
    </span>
  );
}
