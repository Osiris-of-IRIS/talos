/**
 * "Apply to..." button row (T-512, ADR-0037): one button per scope the owning SSP can propagate
 * to (its own asset-type / its own groups — never an arbitrary pick, see `propagateChange.ts`).
 * With `onPreview` it shows first what would be overwritten, and asks (ADR-0037 §5a).
 * Renders nothing when there's nothing to propagate to, or the SSP isn't saved yet (`disabled`).
 */
import { useState } from 'react';
import { Modal } from '@/shared/Modal';
import { StatusLabel } from '@/shared/StatusLabel';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import type { PropagationPreview, PropagationScope, PropagationResult, PropagationSkipReason } from './propagateChange';

interface Props {
  scopes: PropagationScope[];
  disabled?: boolean;
  /** The control the change belongs to, by its label (ADR-0016 §6), for the skip reasons. */
  controlLabel?: string;
  /** For a change that overwrites something. Not needed for one that only adds. */
  onPreview?: (scope: PropagationScope) => Promise<PropagationPreview>;
  onApply: (scope: PropagationScope) => Promise<PropagationResult>;
}

const SKIP_KEY: Record<PropagationSkipReason, string> = {
  'source-not-imported': 'ssp_apply_skip_source_not_imported',
  'control-missing': 'ssp_apply_skip_control_missing',
  'component-not-wired': 'ssp_apply_skip_component_not_wired',
  'already-has-component': 'ssp_apply_skip_already_has_component',
  'already-the-same': 'ssp_apply_skip_already_the_same',
};

export function ApplyToControl({ scopes, disabled, controlLabel, onPreview, onApply }: Props) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [asked, setAsked] = useState<{ scope: PropagationScope; preview: PropagationPreview } | null>(null);

  if (disabled || scopes.length === 0) return null;

  const skippedText = (skipped: PropagationResult['skipped']) =>
    t('ssp_apply_result_skipped', {
      count: skipped.length,
      reasons: skipped.map((s) => `${s.title} (${t(SKIP_KEY[s.reason], { control: controlLabel ?? '' })})`).join('; '),
    });

  async function handleClick(scope: PropagationScope) {
    const preview = await onPreview?.(scope);
    if (preview && preview.changes.length > 0) setAsked({ scope, preview });
    else await apply(scope); // nothing to overwrite: the result says why
  }

  async function apply(scope: PropagationScope) {
    setAsked(null);
    const result = await onApply(scope);
    const parts = [t('ssp_apply_result_updated', { count: result.updated.length })];
    if (result.skipped.length > 0) parts.push(skippedText(result.skipped));
    showToast(parts.join(' '), result.updated.length > 0 ? 'success' : 'warning');
  }

  return (
    <div className="apply-to" data-testid="apply-to-control">
      <em>{t('ssp_apply_to_label')}</em>{' '}
      {scopes.map((scope) => (
        <button
          key={`${scope.kind}-${scope.value}`}
          type="button"
          data-testid="apply-to-scope-button"
          onClick={() => void handleClick(scope)}
        >
          ➜ {scope.label}
        </button>
      ))}
      <Modal open={asked !== null} onClose={() => setAsked(null)} title={t('ssp_apply_preview_title', { scope: asked?.scope.label ?? '' })}>
        {asked && (
          <div data-testid="apply-to-preview">
            <p>{t('ssp_apply_preview_intro', { count: asked.preview.changes.length })}</p>
            <ul className="apply-to-changes">
              {asked.preview.changes.map((c, i) => (
                <li key={i} data-testid="apply-to-change">
                  <strong>{c.title}</strong>{' '}
                  {c.creates && <small data-testid="apply-to-creates">({t(`ssp_apply_creates_${c.creates}`)})</small>}
                  <p>
                    {c.before.status !== c.after.status && (
                      <>
                        <StatusLabel status={c.before.status} /> →{' '}
                      </>
                    )}
                    <StatusLabel status={c.after.status} />
                  </p>
                  {!c.creates && c.before.description !== c.after.description && (
                    <p>
                      {t('ssp_apply_preview_old')} {c.before.description.trim() ? <del>{c.before.description}</del> : <em>{t('ssp_apply_preview_empty')}</em>}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <p>
              {t('ssp_apply_preview_new')} {asked.preview.changes[0]!.after.description.trim() || <em>{t('ssp_apply_preview_empty')}</em>}
            </p>
            {asked.preview.skipped.length > 0 && <p>{skippedText(asked.preview.skipped)}</p>}
            <p>
              <small>{t('ssp_apply_preview_unsaved')}</small>
            </p>
            <button type="button" data-testid="apply-to-confirm" onClick={() => void apply(asked.scope)}>
              {t('ssp_apply_preview_confirm', { count: asked.preview.changes.length })}
            </button>{' '}
            <button type="button" data-testid="apply-to-cancel" onClick={() => setAsked(null)}>
              {t('common_cancel')}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
