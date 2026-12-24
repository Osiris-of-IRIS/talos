// A document's version with its strategy (ADR-0072): typed by the user only when it is manual.
import { useState } from 'react';
import { strategyOf, switchStrategy } from '@/models/documentVersion';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { VersionStrategySelect } from './VersionStrategySelect';

export function VersionField({ version, onChange, optional }: { version: string; onChange: (next: string) => void; optional?: boolean }) {
  const { t } = useI18n();
  // Going back to the strategy the editor was opened with brings back that version.
  const [opened] = useState(version);
  const strategy = strategyOf(version);
  const automatic = strategy !== 'manual';
  return (
    <div className="fields field--wide">
      <Field label={t('md_version_label')} optional={optional} hint={automatic && <span data-testid="md-version-hint">{t(`version_strategy_hint_${strategy}`)}</span>}>
        <input data-testid="md-version" value={version} readOnly={automatic} onChange={(e) => onChange(e.target.value)} />
      </Field>
      <Field label={t('version_strategy_label')} optional={optional}>
        <VersionStrategySelect
          testId="md-version-strategy"
          ariaLabel={t('version_strategy_label')}
          value={strategy}
          onChange={(to) => onChange(strategyOf(opened) === to ? opened : switchStrategy(version, to))}
        />
      </Field>
    </div>
  );
}
