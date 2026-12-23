// BSI's scope properties in the metadata editor, and a document's review status as text (ADR-0069, ADR-0088). A field
// is written when it is left, and only if it changed: older spellings stay until someone edits them.
// Decision IDs: ADR-0069, ADR-0088, ADR-0012.
import { useId, useState, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n';
import { TARGET_AUDIENCES, getReviewStatus, getScope, type ScopeField } from '@/models/scopeProps';
import type { Prop } from '@/models/oscalBase';
import { Field } from '@/shared/form/Field';
import { OptionalMark } from '@/shared/form/OptionalMark';

const KNOWN_STATUS = ['draft', 'in_review', 'approved'];

export function ReviewStatus({ value }: { value: string }) {
  const { t } = useI18n();
  return <>{KNOWN_STATUS.includes(value) ? t(`review_status_${value}`) : value}</>;
}

function ScopeInput({ field, value, onChange }: { field: ScopeField; value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const listId = useId();
  const suggests = field === 'targetAudience';
  return (
    <Field label={t(`md_scope_${field}_label`)} hint={field === 'product' ? undefined : t(`md_scope_${field}_hint`)}>
      <input
        data-testid={`md-scope-${field}`}
        list={suggests ? listId : undefined}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() !== value) onChange(draft);
          setDraft(null);
        }}
      />
      {suggests && (
        <datalist id={listId}>
          {TARGET_AUDIENCES.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      )}
    </Field>
  );
}

/** The scope in one group, so that its fields stand side by side (ADR-0086). */
export function ScopeFields({
  props,
  onChange,
  fields,
  optional,
  children,
}: {
  props: readonly Prop[] | undefined;
  onChange: (field: ScopeField, value: string) => void;
  /** Those BSI allows for the type of document. */
  fields: readonly ScopeField[];
  optional?: boolean;
  /** More fields of the scope. */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const status = getReviewStatus(props);
  return (
    <div role="group" aria-labelledby={headingId} className="field--wide" data-testid="md-scope">
      <p id={headingId}>
        <strong>{t('md_scope_heading')}</strong> {optional && <OptionalMark />}
      </p>
      <div className="fields">
      {fields.map((field) => (
        <ScopeInput key={field} field={field} value={getScope(props, field)} onChange={(v) => onChange(field, v)} />
      ))}
      {children}
      </div>
      {status && (
        <p data-testid="md-review-status">
          {t('mdv_review_status')}: <strong><ReviewStatus value={status} /></strong>
        </p>
      )}
    </div>
  );
}
