// A document's version with its strategy (ADR-0072): typed by the user only when it is manual.
import { useId, useState } from 'react';
import { strategyOf, switchStrategy } from '@/models/documentVersion';
import { useI18n } from '@/shared/i18n';
import { VersionStrategySelect } from './VersionStrategySelect';

export function VersionField({ version, onChange }: { version: string; onChange: (next: string) => void }) {
  const { t } = useI18n();
  const hintId = useId();
  // Going back to the strategy the editor was opened with brings back that version.
  const [opened] = useState(version);
  const strategy = strategyOf(version);
  const automatic = strategy !== 'manual';
  return (
    <div className="md-version-row">
      <label className="md-field md-field--version">
        {t('md_version_label')}{' '}
        <input
          data-testid="md-version"
          value={version}
          readOnly={automatic}
          aria-describedby={automatic ? hintId : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <VersionStrategySelect
        testId="md-version-strategy"
        ariaLabel={t('version_strategy_label')}
        value={strategy}
        onChange={(to) => onChange(strategyOf(opened) === to ? opened : switchStrategy(version, to))}
      />
      {automatic && (
        <small id={hintId} data-testid="md-version-hint">
          {t(`version_strategy_hint_${strategy}`)}
        </small>
      )}
    </div>
  );
}
