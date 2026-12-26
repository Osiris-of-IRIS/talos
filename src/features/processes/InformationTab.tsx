// The impact per information type (FIPS 199), from which TALOS proposes the need of the processes (ADR-0110 §2, §3). Each choice is saved at once.
// Decision IDs: ADR-0110, ADR-0056.
import { useMemo } from 'react';
import { ratingsByKey, setImpact } from '@/data/processStore';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { parseCommaList } from '@/data/commaList';
import type { Asset } from '@/models/asset';
import { GOALS, IMPACT_LEVELS, informationKey, type ImpactLevel, type ProcessData } from '@/models/businessProcess';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';

export function InformationTab({ data, assets }: { data: ProcessData; assets: readonly Asset[] }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const names = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const name of [...data.processes.flatMap((p) => p.informationTypes), ...assets.flatMap((a) => parseCommaList(a.informationTypes)), ...data.ratings.map((r) => r.name)])
      if (!byKey.has(informationKey(name))) byKey.set(informationKey(name), name);
    return [...byKey].sort(([, a], [, b]) => a.localeCompare(b));
  }, [data, assets]);
  const ratings = ratingsByKey(data.ratings);
  return (
    <>
      <p>{t('information_intro')}</p>
      {names.length === 0 ? (
        <p className="tab-empty">
          <Icon name="empty" /> {t('information_empty')}
        </p>
      ) : (
        <StackableTable testId="information-table" compact="named" columns={[t('information_name'), ...GOALS.map((g) => t(`attribute_${g}`))]}>
          {names.map(([key, name]) => (
            <StackRow key={key} data-testid="information-row">
              <StackCell label={t('information_name')}>{name}</StackCell>
              {GOALS.map((goal) => (
                <StackCell key={goal} label={t(`attribute_${goal}`)}>
                  <select
                    aria-label={t('information_level_for', { name, goal: t(`attribute_${goal}`) })}
                    value={ratings.get(key)?.impact[goal] ?? ''}
                    data-testid={`information-${goal}`}
                    onChange={(e) => {
                      setImpact(name, goal, (e.target.value as ImpactLevel) || undefined).catch((error: unknown) => showToast(errorMessage(t, error), 'error'));
                    }}
                  >
                    <option value="">—</option>
                    {IMPACT_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {t(`impact_level_${level}`)}
                      </option>
                    ))}
                  </select>
                </StackCell>
              ))}
            </StackRow>
          ))}
        </StackableTable>
      )}
    </>
  );
}
