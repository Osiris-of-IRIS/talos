/**
 * All risks in one list (ADR-0114 §3; BSI 300-1, annex 3, 15): those of processes and assets, controls that will not be met, and other
 * accepted risks. What is only not met yet is no risk of its own (4.1.2), and a MUSS can not be accepted. An analysed risk never
 * drops out because a catalog is missing. Pure. Decision IDs: ADR-0114, ADR-0103, ADR-0101.
 */
import type { Control } from '@/models/control';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { getReadableId } from '@/models/readableId';
import { RISK_LEVELS } from '@/models/riskLevel';
import { CLOSED, REQUESTED, controlOfItem, itemState, lastAcceptance, poamItemKey } from './poamState';
import { dayOf, remainingLevel, riskFacts } from './riskAnalysis';
import { riskCases, type RiskCase } from './riskApproval';
import { approvalFrom, registerRisks, type NeedDifference, type RegisterRisk, type RegisterStep } from './riskRegister';

export interface RiskRow extends RegisterRisk {
  /** The uuid of the POA&M. */
  poam: string;
  /** Set for the risk of an unmet control. */
  controlId?: string;
  /** At its process or asset, since it was submitted. */
  changed?: NeedDifference[];
  /** The system it is from. */
  system: string;
}

export interface PoamOfSystem {
  uuid: string;
  poam: PlanOfActionAndMilestones;
  system: string;
  controlOf: (id: string) => Control | undefined;
}

const STEP: Partial<Record<RiskCase['step'], RegisterStep>> = { decide: 'decide', approved: 'approved' };

function controlRisks({ uuid, poam, system, controlOf }: PoamOfSystem, today: string): RiskRow[] {
  const cases = new Map(riskCases(poam, { controlOf, today }).map((c) => [c.key, c]));
  const risks = new Map((poam.risks ?? []).map((r) => [r.uuid, r]));
  return poam.poamItems.flatMap((item, i): RiskRow[] => {
    const controlId = controlOfItem(item);
    const risk = risks.get(item.relatedRisks?.[0]?.riskUuid ?? '');
    if (!controlId || !risk) return [];
    const key = poamItemKey(item, i);
    const found = cases.get(key);
    const facts = riskFacts(poam, risk);
    const control = controlOf(controlId);
    const base = { key, poam: uuid, system, controlId, number: control ? getReadableId(control) : controlId, title: item.title, facts, due: '' };
    if (found) {
      if (found.step === 'inform' || !(found.kind === 'permanent' || found.withoutManagement)) return [];
      const { approval, returned, samePerson } = found;
      return [{ ...base, step: STEP[found.step] ?? (facts.rating ? 'submit' : 'rate'), samePerson, ...(approval ? { approval } : {}), ...(returned ? { returned } : {}) }];
    }
    // Closed, no rule of BSI, or its catalog is missing: what the POA&M itself says. A MUSS is among the cases above.
    const accepted = lastAcceptance(risk);
    if (!accepted && !facts.rating) return [];
    const step: RegisterStep = risk.status === CLOSED ? 'closed' : risk.status === REQUESTED ? 'decide' : !accepted ? 'submit' : itemState(risk, today) === 'accepted' ? 'approved' : 'review';
    return [{ ...base, step, samePerson: false, ...(accepted ? { approval: { ...approvalFrom(poam, accepted), until: dayOf(accepted.end) } } : {}) }];
  });
}

const place = (row: RiskRow): [closed: number, priority: number, level: number] => {
  const level = remainingLevel(row.facts);
  return [Number(row.step === 'closed'), row.facts.priority ?? Infinity, level ? -RISK_LEVELS.indexOf(row.facts.rating!.level) : 1];
};

/** The priority somebody gave, then the highest risk first; closed ones at the end. */
export function riskRows(poams: readonly PoamOfSystem[], today: string): RiskRow[] {
  const rows = poams.flatMap((p) => [...registerRisks(p.poam, today).map((r): RiskRow => ({ ...r, poam: p.uuid, system: p.system })), ...controlRisks(p, today)]);
  const places = new Map(rows.map((r) => [r, place(r)]));
  return rows.sort((a, b) => {
    const [x, y] = [places.get(a)!, places.get(b)!];
    return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] - y[1]) || x[2] - y[2] || a.number.localeCompare(b.number, undefined, { numeric: true });
  });
}
