// The tab bar of every artifact read page and editor (ADR-0047 §1): Metadata first, Back-Matter
// last, the type's own tabs between; domain accent per ADR-0010. With the option of ADR-0066 the document and
// each tab say what they are in OSCAL. Decision IDs: ADR-0047, ADR-0010, ADR-0012, ADR-0084.
import type { ReactNode } from 'react';
import { Tabs, type TabItem } from '@/shared/Tabs';
import { OscalNote } from '@/shared/OscalNote';
import { noteOfTab } from '@/shared/oscalNotes';
import { useI18n } from '@/shared/i18n';
import type { OscalArtifactType } from '@/models/oscalBase';
import { Icon } from '@/shared/icon/Icon';

const ACCENT: Partial<Record<OscalArtifactType, string>> = {
  catalog: 'catalog',
  profile: 'profile',
  mappingCollection: 'catalog',
  componentDefinition: 'implementation',
  systemSecurityPlan: 'implementation',
  assessmentPlan: 'assessment',
  assessmentResults: 'assessment',
  planOfActionAndMilestones: 'assessment',
};

interface Props {
  type: OscalArtifactType;
  metadata: () => ReactNode;
  /** The type's own tabs, in order, between Metadata and Back-Matter. */
  tabs: TabItem[];
  backMatter: () => ReactNode;
  backMatterCount: number;
}

export function ArtifactTabs({ type, metadata, tabs, backMatter, backMatterCount }: Props) {
  const { t } = useI18n();
  const explained = (tab: TabItem): TabItem => {
    const note = noteOfTab(type, tab.id);
    if (!note) return tab;
    return {
      ...tab,
      render: () => (
        <>
          <OscalNote about={note} />
          {tab.render()}
        </>
      ),
    };
  };
  return (
    <>
      <OscalNote about={`document_${type}`} />
      <Tabs
        ariaLabel={t('tab_list_aria')}
        accent={ACCENT[type]}
        defaultTabId="metadata"
        tabs={[
          { id: 'metadata', label: t('tab_metadata'), render: metadata },
          ...tabs,
          {
            id: 'back-matter',
            label: t('tab_back_matter'),
            count: backMatterCount,
            render: backMatter,
          },
        ].map(explained)}
      />
    </>
  );
}

/** Empty-state note of a tab that has nothing to show yet (ADR-0047 §1, PO Q6). */
export function EmptyTab({ children }: { children: ReactNode }) {
  return (
    <p className="tab-empty" data-testid="tab-empty">
      <Icon name="empty" /> {children}
    </p>
  );
}
