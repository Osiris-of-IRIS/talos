// The questions of the FAQ by category, in the order of the page (ADR-0093). To add one: put it here and its `<id>.q` and `<id>.a` into
// src/locales/faq.{de,en}.json; `<id>.words` holds further words to find it by. Ids are part of links, so they stay.
// Decision IDs: ADR-0093.
interface Entry {
  id: string;
  /** Where one can do it. `label`: a key of the common texts. */
  links?: { to: string; label: string }[];
}
interface Category {
  id: 'start' | 'data' | 'documents' | 'systems' | 'assessment' | 'automation';
  entries: Entry[];
}

const page = (to: string, name: string) => ({ to, label: `landing_feature_${name}` });
const SETTINGS = { to: '/settings', label: 'settings_link_aria' };

export const FAQ: Category[] = [
  {
    id: 'start',
    entries: [
      { id: 'what' },
      { id: 'first-steps', links: [page('/library', 'library'), page('/assets', 'assets'), page('/bootstrap', 'bootstrap')] },
      { id: 'example', links: [page('/assets?tab=load', 'assets')] },
      { id: 'oscal', links: [SETTINGS] },
    ],
  },
  {
    id: 'data',
    entries: [
      { id: 'data-where' },
      { id: 'data-lost', links: [page('/assets?tab=load', 'assets'), SETTINGS] },
      { id: 'data-share', links: [page('/assets?tab=load', 'assets')] },
      { id: 'data-network' },
    ],
  },
  {
    id: 'documents',
    entries: [{ id: 'compliance' }, { id: 'bsi-rules', links: [SETTINGS] }, { id: 'load-again' }, { id: 'control-removed' }, { id: 'versions', links: [SETTINGS] }],
  },
  {
    id: 'systems',
    entries: [
      { id: 'bootstrap-style', links: [page('/bootstrap', 'bootstrap')] },
      { id: 'bootstrap-again', links: [page('/bootstrap', 'bootstrap')] },
      { id: 'excel', links: [page('/ssps/excel', 'ssps')] },
      { id: 'responsible', links: [page('/responsibilities', 'responsibilities'), page('/bootstrap', 'bootstrap')] },
      { id: 'architecture', links: [page('/architecture', 'architecture')] },
    ],
  },
  {
    id: 'assessment',
    entries: [
      { id: 'assess', links: [page('/assessment-plans/assistant', 'assessment_assistant')] },
      { id: 'actions', links: [page('/poams', 'poams')] },
      { id: 'risk-start', links: [page('/processes', 'processes'), page('/risks', 'risks')] },
      { id: 'risk-method', links: [{ to: '/risks?tab=method', label: 'risk_method_heading' }] },
      { id: 'risk-approve', links: [page('/risks', 'risks'), page('/dashboard', 'dashboard')] },
      { id: 'risk-unmet', links: [page('/poams', 'poams')] },
      { id: 'risk-changed', links: [page('/risks', 'risks'), page('/processes', 'processes')] },
      { id: 'outdated', links: [page('/dashboard', 'dashboard'), SETTINGS] },
      { id: 'notify', links: [SETTINGS] },
    ],
  },
  {
    id: 'automation',
    entries: [
      { id: 'ai-chat', links: [{ to: '/settings?tab=automation&section=connect', label: 'auto_tab_connect' }] },
      { id: 'companion-safe', links: [{ to: '/settings?tab=automation&section=connect', label: 'auto_tab_connect' }] },
      { id: 'companion-why' },
      { id: 'ai-providers', links: [{ to: '/settings?tab=automation&section=sharing', label: 'auto_tab_sharing' }] },
      { id: 'ai-changes', links: [{ to: '/settings?tab=automation', label: 'settings_tab_automation' }] },
      { id: 'ai-review', links: [{ to: '/settings?tab=automation&section=proposals', label: 'auto_tab_proposals' }] },
      { id: 'claude-folder', links: [{ to: '/settings?tab=automation&section=connect', label: 'auto_tab_connect' }] },
      { id: 'no-connection', links: [{ to: '/settings?tab=automation&section=connect', label: 'auto_tab_connect' }] },
      { id: 'tools', links: [{ to: '/settings?tab=automation&section=tools', label: 'auto_tab_tools' }] },
    ],
  },
];
