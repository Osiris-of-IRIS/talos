// Which documents the starchart shows: catalogs, profiles and mappings of the workspace, with a search.
// Decision IDs: ADR-0075 §1.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { Popover } from '@/shared/Popover';
import { Icon } from '@/shared/icon/Icon';

export interface SourceOption {
  uuid: string;
  title: string;
  /** Only if another document has the same title. */
  version?: string;
}
interface Props {
  groups: { label: string; options: SourceOption[]; chosen: ReadonlySet<string>; onToggle: (uuid: string) => void }[];
}

export function SourcePicker({ groups }: Props) {
  const { t } = useI18n();
  const count = groups.reduce((n, g) => n + g.options.filter((o) => g.chosen.has(o.uuid)).length, 0);
  return (
    <Popover name="starchart-sources" label={<><Icon name="library" /> {t('starchart_sources', { count })}</>}>
      {() => <SourceList groups={groups} />}
    </Popover>
  );
}

function SourceList({ groups }: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, options: g.options.filter((o) => o.title.toLowerCase().includes(needle)) }))
    .filter((g) => g.options.length > 0);
  return (
    <>
      <input
        type="search"
        autoFocus
        placeholder={t('starchart_sources_search')}
        aria-label={t('starchart_sources_search')}
        data-testid="starchart-sources-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 && <p className="starchart-muted">{t('starchart_sources_none')}</p>}
      {shown.map((g) => (
        <fieldset key={g.label}>
          <legend>{g.label}</legend>
          {g.options.map((o) => (
            <label key={o.uuid} data-testid="starchart-source">
              <input type="checkbox" checked={g.chosen.has(o.uuid)} onChange={() => g.onToggle(o.uuid)} />
              <span>
                {o.title} {o.version && <small className="starchart-muted">{o.version}</small>}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}
