// The homepage (ADR-0081): two doors into an empty workspace, then the workflow or the state of the SSPs. What needs the
// documents themselves is loaded after the page is there (ADR-0074).
// Decision IDs: ADR-0081, ADR-0006, ADR-0029, ADR-0066, ADR-0074.
import { lazy, Suspense, useEffect, useState } from 'react';
import { countWorkspace, type WorkspaceSize } from '@/data/workspaceCounts';
import { useEnvironmentStore } from '@/features/assets/environmentStore';
import { logger } from '@/shared/logger';
import { useUserSettingsState } from '@/shared/useUserSettings';
import { HomeHero } from './home/HomeHero';
import { homeView } from './home/homeView';
import { SetupSteps } from './home/SetupSteps';
import { StartDoors } from './home/StartDoors';
import { Tour } from './home/Tour';
import { Workflow } from './home/Workflow';
import './home/home.css';

const HomeState = lazy(() => import('./home/HomeState').then((m) => ({ default: m.HomeState })));
const NextStepOfWorkspace = lazy(() => import('./home/NextStepCard').then((m) => ({ default: m.NextStepOfWorkspace })));
const RecentDocuments = lazy(() => import('./home/RecentDocuments').then((m) => ({ default: m.RecentDocuments })));

/** null until it is counted. `loads` changes when an environment was loaded on this page. */
function useWorkspaceSize(loads: number): WorkspaceSize | null {
  const [size, setSize] = useState<WorkspaceSize | null>(null);
  useEffect(() => {
    let active = true;
    countWorkspace()
      .catch((error: unknown) => {
        logger.error('Workspace could not be counted', ['ADR-0081', 'ADR-0004'], { error: String(error) });
        return { counts: {}, assets: 0 };
      })
      .then((counted) => active && setSize(counted));
    return () => {
      active = false;
    };
  }, [loads]);
  return size;
}

export function LandingPage() {
  const { settings, loaded } = useUserSettingsState();
  const { loads, source } = useEnvironmentStore();
  const size = useWorkspaceSize(loads);
  const [started, setStarted] = useState(false);
  if (!size || !loaded) return <main className="home" aria-busy="true" />;

  const { counts, assets } = size;
  const view = homeView(settings.views.homepage, counts, assets);
  const expert = settings.expert.showOscalDetails;
  const workflow = <Workflow size={size} compact={view !== 'path'} expert={expert} overview={view !== 'state'} />;
  return (
    <main className="home" data-view={view}>
      <HomeHero large={view === 'start'} />
      {view === 'start' && <StartDoors onStart={() => setStarted(true)} />}
      {view !== 'start' && source === 'example' && <Tour focus={started} />}
      {view === 'path' &&
        (counts.systemSecurityPlan ? (
          <Suspense fallback={<div className="home-card home-next" aria-busy="true" />}>
            <NextStepOfWorkspace size={size} refreshKey={loads} />
          </Suspense>
        ) : (
          <SetupSteps size={size} />
        ))}
      {view === 'state' && (
        <Suspense fallback={<div className="home-state-loading" aria-busy="true" />}>
          <HomeState size={size} refreshKey={loads} />
        </Suspense>
      )}
      {workflow}
      {view === 'path' && (
        <Suspense>
          <RecentDocuments refreshKey={loads} />
        </Suspense>
      )}
    </main>
  );
}
