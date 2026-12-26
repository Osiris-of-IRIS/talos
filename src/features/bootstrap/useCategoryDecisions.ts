// Decisions about categories without assets after a run: what is stored in the SSP of the ISMS, what is selected, and the reason that is being
// typed (ADR-0108 §2). Decision IDs: ADR-0108, ADR-0096.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkCategories, type CategoryCheck } from '@/data/categoryCheck';
import { changeCategoryDecisions } from '@/data/categoryDecisionStore';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { categoryDecisions, type CategoryDecision } from '@/models/categoryDecisions';
import { utcToday } from '@/models/day';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { findSspByCorrelationKey, ISMS_CORRELATION_KEY } from './bootstrapProvenance';

export interface CategoryDecisionsState {
  check: CategoryCheck;
  /** The SSP of the ISMS; `null` = there is none, so there is no place for a decision; absent while it loads. */
  sspUuid: string | null | undefined;
  selected: ReadonlySet<string>;
  toggle: (category: UncoveredCategory) => void;
  reason: string;
  setReason: (reason: string) => void;
  busy: boolean;
  save: () => Promise<void>;
  takeBack: (uuid: string) => Promise<void>;
}

export function useCategoryDecisions(uncovered: readonly UncoveredCategory[], covered: readonly string[]): CategoryDecisionsState {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [sspUuid, setSspUuid] = useState<string | null>();
  const [decisions, setDecisions] = useState<CategoryDecision[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(reason, '');

  const show = useCallback((ssp: SystemSecurityPlan | undefined) => setDecisions(categoryDecisions(ssp?.systemCharacteristics.props)), []);
  useEffect(() => {
    let active = true;
    void ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan')
      .getAll()
      .then((all) => {
        if (!active) return;
        const isms = findSspByCorrelationKey(all, ISMS_CORRELATION_KEY);
        setSspUuid(isms?.uuid ?? null);
        show(isms?.artifact);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setSspUuid(null);
        showToast(errorMessage(t, e), 'error');
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per run: `uncovered` is new after each
  }, [uncovered]);

  const check = useMemo(() => checkCategories(uncovered, covered, decisions), [uncovered, covered, decisions]);

  async function change(changes: Parameters<typeof changeCategoryDecisions>[1]): Promise<boolean> {
    if (!sspUuid) return false;
    setBusy(true);
    try {
      show(await changeCategoryDecisions(sspUuid, changes));
      return true;
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    check,
    sspUuid,
    selected,
    /** What is within a category comes along: without outsourcing there are no cloud services. */
    toggle: ({ uuid }) =>
      setSelected((before) => {
        const next = new Set(before);
        if (next.delete(uuid)) return next;
        for (const c of check.open) if (c.uuid === uuid || c.ancestors.includes(uuid)) next.add(c.uuid);
        return next;
      }),
    reason,
    setReason,
    busy,
    save: async () => {
      const day = utcToday();
      if (!(await change({ add: check.open.filter((c) => selected.has(c.uuid)).map(({ uuid, title }) => ({ uuid, title, reason, day })) }))) return;
      setSelected(new Set());
      setReason('');
    },
    takeBack: async (uuid) => void (await change({ remove: [uuid] })),
  };
}
