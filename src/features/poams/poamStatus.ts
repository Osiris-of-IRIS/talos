// POA&M item statuses (OSCAL risk-status) and their text keys (ADR-0059).
export const POAM_STATUSES = [
  'open',
  'investigating',
  'remediating',
  'deviation-requested',
  'deviation-approved',
  'closed',
] as const;
export const statusKey = (status: string) => `poam_status_${status.replace(/-/g, '_')}`;
