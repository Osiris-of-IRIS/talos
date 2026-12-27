// What the panel shows (ADR-0113 §2): for a document the next steps, what belongs to it and its assistant; for a list what was edited last and all
// assistants. Beside that the chat (ADR-0116). Decision IDs: ADR-0113, ADR-0116.
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { navigationGroups, type Action } from '@/app/navigation';
import { recentDocuments } from '@/app/home/recentDocuments';
import { DOCUMENT_TYPES } from '@/data/backMatterTargets';
import { subscribeWorkspace, type StoredArtifact } from '@/data/db';
import { nextSteps, relatedDocuments } from '@/data/relatedDocuments';
import { workspaceDocuments } from '@/data/workspaceDocuments';
import { useAssetsStore } from '@/features/assets/store';
import { DOCUMENT_ICON, documentListPath, documentPath } from '@/features/shared/documentPath';
import { utcToday } from '@/models/day';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { logger } from '@/shared/logger';
import type { PanelPage } from './panelPage';
import { usePanelView } from './panelView';

const ChatPanel = lazy(() => import('@/features/automation/chat/ChatPanel').then((m) => ({ default: m.ChatPanel })));

/** A profile can have a hundred SSPs. */
const SHOWN = 3;
const ASSISTANT: Partial<Record<OscalArtifactType, string>> = {
  catalog: '/profiles/assistant',
  profile: '/bootstrap',
  componentDefinition: '/component-definitions/assistant',
  systemSecurityPlan: '/assessment-plans/assistant',
};

/** A run of the bootstrap writes a hundred documents: they are read again once it is quiet. */
const QUIET_MS = 400;

/** Read again after every change of the workspace in this tab. */
function useDocuments(): readonly StoredArtifact[] | null {
  const [documents, setDocuments] = useState<readonly StoredArtifact[] | null>(null);
  useEffect(() => {
    let active = true;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      void workspaceDocuments(DOCUMENT_TYPES)
        .then((all) => active && setDocuments(all))
        .catch((e: unknown) => logger.warn('Panel shown without documents', ['ADR-0113'], { event: 'panel_documents_failed', component: 'SidePanel', error: String(e) }));
    const stop = subscribeWorkspace(() => {
      clearTimeout(quiet);
      quiet = setTimeout(read, QUIET_MS);
    });
    read();
    return () => {
      active = false;
      clearTimeout(quiet);
      stop();
    };
  }, []);
  return documents;
}

function Section({ name, title, children }: { name: string; title: string; children: ReactNode }) {
  return (
    <section data-testid={`side-panel-${name}`}>
      <h2>{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

function DocumentItem({ record }: { record: StoredArtifact }) {
  const { t } = useI18n();
  return (
    <li>
      <Icon name={DOCUMENT_ICON[record.type]} /> <Link to={documentPath(record.type, record.uuid)}>{(record.artifact as OscalArtifact).metadata.title}</Link>
      <small>{t(`document_type_${record.type}`)}</small>
    </li>
  );
}

function Assistants({ actions }: { actions: readonly Action[] }) {
  const { t } = useI18n();
  if (actions.length === 0) return null;
  return (
    <Section name="assistants" title={t('panel_assistants')}>
      {actions.map((a) => (
        <li key={a.path}>
          <Icon name={a.icon} /> <Link to={a.path}>{t(a.actionKey)}</Link>
          <small>{t(`document_type_${a.creates}`)}</small>
        </li>
      ))}
    </Section>
  );
}

function AboutDocument({ record, documents }: { record: StoredArtifact; documents: readonly StoredArtifact[] }) {
  const { t } = useI18n();
  const steps = nextSteps(record, documents, utcToday());
  const related = relatedDocuments(record, documents);
  const types = [...new Set(related.map((r) => r.type))];
  return (
    <>
      {steps.length > 0 && (
        <Section name="steps" title={t('panel_next')}>
          {steps.map((s, i) => (
            <li key={`${s.id} ${i}`}>
              <Link to={s.to}>{t(`panel_step_${s.id}`, { count: s.count ?? 0 })}</Link>
            </li>
          ))}
        </Section>
      )}
      {related.length > 0 && (
        <Section name="related" title={t('panel_related')}>
          {types.flatMap((type) => {
            const all = related.filter((r) => r.type === type);
            return [
              ...all.slice(0, SHOWN).map((r) => <DocumentItem key={r.uuid} record={r} />),
              ...(all.length > SHOWN
                ? [
                    <li key={type}>
                      <Link to={documentListPath(type)}>{t('panel_more', { count: all.length - SHOWN, type: t(`document_type_${type}`) })}</Link>
                    </li>,
                  ]
                : []),
            ];
          })}
        </Section>
      )}
    </>
  );
}

function Overview({ page }: { page: PanelPage }) {
  const { t } = useI18n();
  const hasAssets = useAssetsStore((s) => s.assets.length > 0);
  const documents = useDocuments();
  const usable = navigationGroups(hasAssets).flatMap((g) => g.actions).filter((a) => !a.disabledKey);
  if (page.kind === 'document') {
    const record = documents?.find((r) => r.type === page.type && r.uuid === page.uuid);
    return (
      <>
        {record && documents && <AboutDocument record={record} documents={documents} />}
        <Assistants actions={usable.filter((a) => a.path === ASSISTANT[page.type])} />
      </>
    );
  }
  const recent = documents && recentDocuments(documents);
  return (
    <>
      {recent && recent.documents.length > 0 && (
        <Section name="recent" title={t(recent.edited ? 'home_recent_edited' : 'home_recent_added')}>
          {recent.documents.map((r) => (
            <DocumentItem key={r.uuid} record={r} />
          ))}
        </Section>
      )}
      <Assistants actions={usable} />
    </>
  );
}

export function PanelContent({ page }: { page: PanelPage }) {
  const { t } = useI18n();
  const chat = usePanelView((s) => s.chat);
  const choose = (next: boolean) => usePanelView.setState({ chat: next });
  return (
    <>
      <div className="side-panel-choice" role="group" aria-label={t('panel_choice')}>
        <button type="button" aria-pressed={!chat} data-testid="panel-overview" onClick={() => choose(false)}>
          {t('panel_overview')}
        </button>
        <button type="button" aria-pressed={chat} data-testid="panel-chat" onClick={() => choose(true)}>
          {t('panel_chat')}
        </button>
      </div>
      {chat ? (
        <Suspense fallback={<p>{t('common_loading')}</p>}>
          <ChatPanel page={page} />
        </Suspense>
      ) : (
        <Overview page={page} />
      )}
    </>
  );
}
