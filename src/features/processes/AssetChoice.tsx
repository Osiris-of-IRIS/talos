// Which assets a process needs directly: those chosen first, then what the search finds. Decision IDs: ADR-0110.
import { useState } from 'react';
import type { Asset } from '@/models/asset';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';

/** More of them are found by searching. */
const SHOWN = 20;

export function AssetChoice({ assets, value, onChange }: { assets: readonly Asset[]; value: readonly string[]; onChange: (ids: string[]) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  // Those chosen when the page opened stay on top; what is ticked now stays where it is.
  const [first] = useState(() => new Set(value));
  const chosen = new Set(value);
  const names = new Map(assets.map((a) => [a.assetId, a.name]));
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = assets.filter((a) => !first.has(a.assetId) && words.every((w) => `${a.assetId} ${a.name}`.toLowerCase().includes(w)));
  const shown = [...first, ...matches.filter((a, i) => i < SHOWN || chosen.has(a.assetId)).map((a) => a.assetId)];
  // Ticked, but not among what the search shows.
  const ids = [...shown, ...value.filter((id) => !shown.includes(id))];
  return (
    <fieldset aria-describedby="process-assets-hint" data-testid="process-assets">
      <legend>{t('process_assets')}</legend>
      <p>
        <small id="process-assets-hint">{t('process_assets_hint')}</small>
      </p>
      {assets.length > SHOWN && (
        <Field label={t('common_search')} hint={matches.length > SHOWN ? t('process_assets_more', { count: matches.length - SHOWN }) : undefined}>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} data-testid="process-assets-search" />
        </Field>
      )}
      <ul className="asset-choice">
        {ids.map((id) => (
          <li key={id}>
            <label>
              <input type="checkbox" checked={chosen.has(id)} onChange={() => onChange(chosen.has(id) ? value.filter((v) => v !== id) : [...value, id])} data-testid="process-asset" />{' '}
              {id} {names.get(id) ?? t('process_asset_gone')}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
