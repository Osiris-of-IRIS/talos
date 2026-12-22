// Whether a compliance state is shown (ADR-0066): "not compliant" always, since the gate refuses such a
// document; everything else to OSCAL experts only. Decision IDs: ADR-0066, ADR-0040.
import type { ComplianceReport } from '@/models/compliance';

export const showsCompliance = (report: ComplianceReport | undefined, expert: boolean): boolean =>
  expert || report?.status === 'non-compliant';
