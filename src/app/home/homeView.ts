/** Which homepage a workspace gets (ADR-0081 §2). Decision IDs: ADR-0081. */
import type { OscalArtifactType } from '@/models/oscalBase';
import type { HomepageView } from '@/models/userSettings';

export type WorkspaceCounts = Partial<Record<OscalArtifactType, number>>;
/** `start`: nothing there yet. `path`: the workflow. `state`: how the systems stand. */
export type HomeView = 'start' | 'path' | 'state';

export function homeView(setting: HomepageView, counts: WorkspaceCounts, assets: number): HomeView {
  if (assets === 0 && Object.values(counts).every((n) => !n)) return 'start';
  // Without an SSP there is no state to show, whatever the setting says.
  return setting === 'path' || !counts.systemSecurityPlan ? 'path' : 'state';
}
