// The document picker of "Resolve…" (ADR-0064 §3): every fitting document, workspace first, then the
// BSI library, each marked with its origin; one search field over title, root uuid, document-id and
// keywords. Decision IDs: ADR-0064, ADR-0013, ADR-0012.
import { useState } from 'react';
import { matchesPickerQuery, type PickerItem } from '@/data/referencePicker';
import { useI18n } from '@/shared/i18n';
import './referencePicker.css';

interface Props {
  items: readonly PickerItem[];
  disabled: boolean;
  /** Type, version and date of an item, as elsewhere in the dialog. */
  describe: (item: PickerItem) => string;
  onPick: (item: PickerItem) => void;
}

export function ReferencePicker({ items, disabled, describe, onPick }: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const shown = items.filter((i) => matchesPickerQuery(i, query));
  return (
    <>
      <input
        type="search"
        data-testid="resolve-ref-pick-search"
        aria-label={t('resolve_ref_pick_search')}
        placeholder={t('resolve_ref_pick_search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="reference-picker" data-testid="resolve-ref-pick">
        {shown.map((item) => (
          <li key={`${item.origin} ${item.key}`} data-origin={item.origin}>
            <button type="button" data-testid={`resolve-ref-pick-${item.key}`} disabled={disabled} onClick={() => onPick(item)}>
              {item.title}
            </button>{' '}
            <span className={item.origin === 'library' ? 'imported-badge' : 'reference-picker-origin'}>
              {t(item.origin === 'library' ? 'resolve_ref_origin_library' : 'resolve_ref_origin_workspace')}
            </span>{' '}
            <small>{describe(item)}</small>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p data-testid="resolve-ref-pick-none">{t('resolve_ref_pick_none')}</p>}
    </>
  );
}
