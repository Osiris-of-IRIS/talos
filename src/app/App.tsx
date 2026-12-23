// App shell: HashRouter + sidebar + routes. Decision IDs: ADR-0002, ADR-0006, ADR-0020, ADR-0012, ADR-0029, ADR-0033, ADR-0041, ADR-0074.
import { lazy, Suspense, type ComponentType } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ThemeToggle } from '@/shared/ThemeToggle';
import { useApplyTheme } from '@/shared/theme';
import { LanguageSwitcher } from '@/shared/LanguageSwitcher';
import { I18nProvider } from '@/shared/i18n';
import { ToastProvider } from '@/shared/toast';
import { BsiFindingsProvider } from '@/features/shared/bsiRules/BsiFindingsProvider';
import { PageLoadBoundary } from './PageLoadBoundary';
import { UpdateNotice } from './UpdateNotice';
import { AutomationStatus } from '@/features/automation/AutomationStatus';
import { NotificationWatch } from '@/features/notifications/NotificationWatch';
import { Sidebar } from './Sidebar';
import { FaqLink } from './FaqLink';
import { SettingsLink } from './SettingsLink';
import { LandingPage } from './LandingPage';
import './app.css';

// Every page but the landing page is loaded on first visit, so the first load stays inside its budget
// (ADR-0074 §3, docs/performance.md).
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const SettingsPage = page(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const ComponentDefinitionsListPage = page(() => import('@/features/componentDefinitions/ComponentDefinitionsListPage'), 'ComponentDefinitionsListPage');
const ComponentDefinitionDetailPage = page(() => import('@/features/componentDefinitions/ComponentDefinitionDetailPage'), 'ComponentDefinitionDetailPage');
const ComponentDefinitionEditorPage = page(() => import('@/features/componentDefinitions/ComponentDefinitionEditorPage'), 'ComponentDefinitionEditorPage');
const ComponentDefinitionAssistantPage = page(() => import('@/features/componentDefinitions/ComponentDefinitionAssistantPage'), 'ComponentDefinitionAssistantPage');
const SspListPage = page(() => import('@/features/ssps/SspListPage'), 'SspListPage');
const SspDetailPage = page(() => import('@/features/ssps/SspDetailPage'), 'SspDetailPage');
const SspEditorPage = page(() => import('@/features/ssps/SspEditorPage'), 'SspEditorPage');
const CatalogDetailPage = page(() => import('@/features/catalogs/CatalogDetailPage'), 'CatalogDetailPage');
const CatalogsListPage = page(() => import('@/features/catalogs/CatalogsListPage'), 'CatalogsListPage');
const ProfilesListPage = page(() => import('@/features/profiles/ProfilesListPage'), 'ProfilesListPage');
const ProfileDetailPage = page(() => import('@/features/profiles/ProfileDetailPage'), 'ProfileDetailPage');
const ProfileEditorPage = page(() => import('@/features/profiles/ProfileEditorPage'), 'ProfileEditorPage');
const ProfileCreationAssistantPage = page(() => import('@/features/profiles/ProfileCreationAssistantPage'), 'ProfileCreationAssistantPage');
const LibraryPage = page(() => import('@/features/library/LibraryPage'), 'LibraryPage');
const AssetsListPage = page(() => import('@/features/assets/AssetsListPage'), 'AssetsListPage');
const SspGroupsPage = page(() => import('@/features/sspGroups/SspGroupsPage'), 'SspGroupsPage');
const BootstrapAssistantPage = page(() => import('@/features/bootstrap/BootstrapAssistantPage'), 'BootstrapAssistantPage');
const AssessmentPlansListPage = page(() => import('@/features/assessmentPlans/AssessmentPlansListPage'), 'AssessmentPlansListPage');
const AssessmentPlanDetailPage = page(() => import('@/features/assessmentPlans/AssessmentPlanDetailPage'), 'AssessmentPlanDetailPage');
const AssessmentPlanEditorPage = page(() => import('@/features/assessmentPlans/AssessmentPlanEditorPage'), 'AssessmentPlanEditorPage');
const AssessmentPlanAssistantPage = page(() => import('@/features/assessmentPlans/AssessmentPlanAssistantPage'), 'AssessmentPlanAssistantPage');
const AssessmentResultsListPage = page(() => import('@/features/assessmentResults/AssessmentResultsListPage'), 'AssessmentResultsListPage');
const AssessmentResultsDetailPage = page(() => import('@/features/assessmentResults/AssessmentResultsDetailPage'), 'AssessmentResultsDetailPage');
const AssessmentResultsEditorPage = page(() => import('@/features/assessmentResults/AssessmentResultsEditorPage'), 'AssessmentResultsEditorPage');
const PoamsListPage = page(() => import('@/features/poams/PoamsListPage'), 'PoamsListPage');
const PoamDetailPage = page(() => import('@/features/poams/PoamDetailPage'), 'PoamDetailPage');
const PoamEditorPage = page(() => import('@/features/poams/PoamEditorPage'), 'PoamEditorPage');
const MappingsListPage = page(() => import('@/features/mappings/MappingsListPage'), 'MappingsListPage');
const MappingDetailPage = page(() => import('@/features/mappings/MappingDetailPage'), 'MappingDetailPage');
const StarchartPage = page(() => import('@/features/starchart/StarchartPage'), 'StarchartPage');
const AutomationPage = page(() => import('@/features/automation/AutomationPage'), 'AutomationPage');
const FaqPage = page(() => import('@/features/faq/FaqPage'), 'FaqPage');
const ArchitecturePage = page(() => import('@/features/architecture/ArchitecturePage'), 'ArchitecturePage');
const DashboardPage = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');

export function App() {
  // Theme is a user setting (ADR-0041): follow it live, wherever it is changed.
  useApplyTheme();
  return (
    <I18nProvider>
      <UpdateNotice />
      <NotificationWatch />
      <ToastProvider>
        <BsiFindingsProvider>
          {/* No transitions: while a page loads, the previous one must not stay clickable (ADR-0074 §3). */}
          <HashRouter useTransitions={false}>
            <div className="app-shell">
              <Sidebar />
              <div className="app-content">
                <div className="app-topbar">
                  <AutomationStatus />
                  <FaqLink />
                  <SettingsLink />
                  <LanguageSwitcher />
                  <ThemeToggle />
                </div>
                <PageLoadBoundary>
                  <Suspense fallback={<main aria-busy="true" />}>
                    <Routes>
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/component-definitions" element={<ComponentDefinitionsListPage />} />
                      <Route path="/component-definitions/new" element={<ComponentDefinitionEditorPage />} />
                      <Route path="/component-definitions/assistant" element={<ComponentDefinitionAssistantPage />} />
                      <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
                      <Route path="/component-definitions/:uuid/edit" element={<ComponentDefinitionEditorPage />} />
                      <Route path="/assessment-plans" element={<AssessmentPlansListPage />} />
                      <Route path="/assessment-plans/assistant" element={<AssessmentPlanAssistantPage />} />
                      <Route path="/assessment-plans/:uuid" element={<AssessmentPlanDetailPage />} />
                      <Route path="/assessment-plans/:uuid/edit" element={<AssessmentPlanEditorPage />} />
                      <Route path="/assessment-results" element={<AssessmentResultsListPage />} />
                      <Route path="/assessment-results/:uuid" element={<AssessmentResultsDetailPage />} />
                      <Route path="/assessment-results/:uuid/edit" element={<AssessmentResultsEditorPage />} />
                      <Route path="/poams" element={<PoamsListPage />} />
                      <Route path="/poams/:uuid" element={<PoamDetailPage />} />
                      <Route path="/poams/:uuid/edit" element={<PoamEditorPage />} />
                      <Route path="/mappings" element={<MappingsListPage />} />
                      <Route path="/mappings/:uuid" element={<MappingDetailPage />} />
                      <Route path="/starchart" element={<StarchartPage />} />
                      <Route path="/ssps" element={<SspListPage />} />
                      <Route path="/ssps/new" element={<SspEditorPage />} />
                      <Route path="/ssps/:uuid" element={<SspDetailPage />} />
                      <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
                      <Route path="/ssp-groups" element={<SspGroupsPage />} />
                      <Route path="/catalogs" element={<CatalogsListPage />} />
                      <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
                      <Route path="/profiles" element={<ProfilesListPage />} />
                      <Route path="/profiles/new" element={<ProfileEditorPage />} />
                      <Route path="/profiles/assistant" element={<ProfileCreationAssistantPage />} />
                      <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
                      <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
                      <Route path="/library" element={<LibraryPage />} />
                      <Route path="/assets" element={<AssetsListPage />} />
                      <Route path="/bootstrap" element={<BootstrapAssistantPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/automation" element={<AutomationPage />} />
                      <Route path="/faq" element={<FaqPage />} />
                      <Route path="/architecture" element={<ArchitecturePage />} />
                      <Route path="/dashboard" element={<DashboardPage />} />
                    </Routes>
                  </Suspense>
                </PageLoadBoundary>
              </div>
            </div>
          </HashRouter>
        </BsiFindingsProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
