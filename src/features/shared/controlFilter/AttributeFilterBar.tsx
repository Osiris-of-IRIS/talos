/**
 * Filter of a control list by BSI's attributes (ADR-0097): security level and threats, the others behind "More filters".
 * Offers only what the controls have, and says which controls a filter hides because they have no value.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import type { Control } from '@/models/control';
import {
  CONTROL_ATTRIBUTES,
  NO_ATTRIBUTE_FILTER,
  activeAttributes,
  attributeOptions,
  type AttributeFilter,
  type AttributeFilterResult,
  type AttributeOption,
  type ControlAttribute,
} from '@/models/controlAttributes';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Popover } from '@/shared/Popover';
import { useToast } from '@/shared/toast';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import './attributeFilter.css';

const GOAL_LABELS = { '1': 'attribute_goal_contributes', '2': 'attribute_goal_central' };
/** Texts for BSI's values; any other value is shown as it is. */
const VALUE_LABELS: Partial<Record<ControlAttribute, Record<string, string>>> = {
  securityLevel: { 'normal-SdT': 'attribute_level_normal', erhöht: 'attribute_level_elevated' },
  effort: Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [String(n), `attribute_effort_${n}`])),
  confidentiality: GOAL_LABELS,
  integrity: GOAL_LABELS,
  availability: GOAL_LABELS,
  authenticity: GOAL_LABELS,
};

/** So many chosen threats are named on the button, more are counted. */
const NAMED_THREATS = 2;

interface Props {
  /** The controls that can be chosen, before any filter. */
  entries: readonly [string, Control][];
  filter: AttributeFilter;
  onChange: (next: AttributeFilter) => void;
  /** What the filter leaves of the list. */
  result: AttributeFilterResult;
}

export function AttributeFilterBar({ entries, filter, onChange, result }: Props) {
  const { t } = useI18n();
  const moreId = useId();
  const [open, setOpen] = useState(false);
  const { titles, load } = useThreatTitles();
  const options = useMemo(() => attributeOptions(entries), [entries]);
  const active = activeAttributes(filter);
  // An attribute the filter uses is offered even if no control has it: an address can ask for anything.
  const offered = CONTROL_ATTRIBUTES.filter((attribute) => options.has(attribute) || active.includes(attribute));
  if (offered.length === 0) return null;

  const others = offered.filter((attribute) => attribute !== 'securityLevel' && attribute !== 'threats');
  const othersInUse = others.filter((attribute) => active.includes(attribute)).length;
  const count = (n: number) => (n > 0 ? ` (${n})` : '');

  const label = (attribute: ControlAttribute, value: string) => {
    const key = VALUE_LABELS[attribute]?.[value];
    if (key) return t(key);
    return attribute === 'threats' ? [value, titles.get(value)].filter(Boolean).join(' ') : value;
  };
  const choices = (attribute: ControlAttribute) => {
    const known = options.get(attribute) ?? [];
    const chosen = filter.chosen[attribute] ?? [];
    const unknown = chosen.filter((value) => !known.some((o) => o.value === value)).map((value) => ({ value, count: 0 }));
    return (
      <Choices
        options={[...known, ...unknown]}
        chosen={chosen}
        label={(value) => label(attribute, value)}
        onChange={(values) => onChange({ ...filter, chosen: { ...filter.chosen, [attribute]: values } })}
      />
    );
  };
  const threats = filter.chosen.threats ?? [];
  const threatsInUse = threats.length > NAMED_THREATS ? count(threats.length) : threats.length > 0 ? `: ${threats.join(', ')}` : '';
  const group = (attribute: ControlAttribute) => (
    <div key={attribute} role="group" aria-label={t(`attribute_${attribute}`)} className="attribute-group" data-testid={`attribute-${attribute}`}>
      <strong>{t(`attribute_${attribute}`)}</strong>
      {choices(attribute)}
    </div>
  );

  return (
    <div className="attribute-filter" role="group" aria-label={t('attribute_filter_label')} data-testid="attribute-filter">
      <div className="attribute-filter-row">
        {offered.includes('securityLevel') && group('securityLevel')}
        {offered.includes('threats') && (
          <Popover name="attribute-threats" label={`${t('attribute_threats')}${threatsInUse}`}>
            {() => (
              <OnOpen run={load}>
                <div role="group" aria-label={t('attribute_threats')}>{choices('threats')}</div>
              </OnOpen>
            )}
          </Popover>
        )}
        {others.length > 0 && (
          <button type="button" aria-expanded={open} aria-controls={open ? moreId : undefined} data-testid="attribute-filter-more" onClick={() => setOpen(!open)}>
            {t('attribute_filter_more')}{count(othersInUse)} {open ? '▴' : '▾'}
          </button>
        )}
        {active.length > 0 && (
          <button type="button" data-testid="attribute-filter-reset" onClick={() => onChange(NO_ATTRIBUTE_FILTER)}>
            <Icon name="close" /> {t('attribute_filter_reset')}
          </button>
        )}
      </div>
      {open && <div id={moreId} className="attribute-filter-more">{others.map(group)}</div>}
      {result.unassigned > 0 && (
        <p data-testid="attribute-filter-unassigned">
          {t('attribute_filter_unassigned', { count: result.unassigned, attributes: result.missing.map((a) => t(`attribute_${a}`)).join(', ') })}{' '}
          <label>
            <input
              type="checkbox"
              checked={filter.includeUnassigned}
              onChange={(e) => onChange({ ...filter, includeUnassigned: e.target.checked })}
            />{' '}
            {t('attribute_filter_include_unassigned')}
          </label>
        </p>
      )}
    </div>
  );
}

function Choices({ options, chosen, label, onChange }: {
  options: readonly AttributeOption[];
  chosen: readonly string[];
  label: (value: string) => string;
  onChange: (values: string[]) => void;
}) {
  return options.map(({ value, count }) => (
    <label key={value}>
      <input
        type="checkbox"
        checked={chosen.includes(value)}
        onChange={(e) => onChange(e.target.checked ? [...chosen, value] : chosen.filter((v) => v !== value))}
      />{' '}
      <span>{label(value)} <small>({count})</small></span>
    </label>
  ));
}

/** Runs once each time its content opens. */
function OnOpen({ run, children }: { run: () => void; children: React.ReactNode }) {
  const latest = useRef(run);
  useEffect(() => latest.current(), []);
  return children;
}

/** BSI's names of the threats, loaded on demand; a failure is said, and the next call tries again (ADR-0039). */
function useThreatTitles(): { titles: ReadonlyMap<string, string>; load: () => void } {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map());
  const state = useRef<'open' | 'loading' | 'done'>('open');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function load() {
    if (state.current !== 'open') return;
    state.current = 'loading';
    void loadThreatCatalog()
      .then((loaded) => {
        state.current = 'done';
        if (!mounted.current) return;
        setTitles(new Map(loaded.rows.map((row) => [row.id, row.title])));
        const warning = upstreamWarningMessage(t, loaded);
        if (warning) showToast(warning, 'warning');
      })
      .catch((e: unknown) => {
        state.current = 'open';
        // The ids can still be chosen, so this is no error.
        if (mounted.current) showToast(errorMessage(t, e), 'warning');
      });
  }
  return { titles, load };
}
