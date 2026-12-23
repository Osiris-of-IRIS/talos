// The navigation on the left: logo (leads home), search and the features in the order of the workflow. Closed, it is a rail of
// icons; in a narrow window it is a menu that opens over the page. Decision IDs: ADR-0029, ADR-0081, ADR-0082.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { useAssetsStore } from '@/features/assets/store';
import { navigationGroups, type Action, type Feature, type FeatureGroup } from './navigation';
import { GlobalSearch } from './GlobalSearch';
import logo from '@/assets/logo.png';
import './sidebar.css';

/** As in sidebar.css: a window this narrow has no room for the sidebar beside the page. */
const NARROW = '(max-width: 720px)';
const isNarrow = () => window.matchMedia?.(NARROW).matches ?? false;

/** `alone`: only the icon is seen, so the title is its name and tooltip. */
function Entry({ feature, group, alone }: { feature: Feature | Action; group: FeatureGroup; alone: boolean }) {
  const { t } = useI18n();
  const title = t(feature.titleKey);
  const why = 'disabledKey' in feature && feature.disabledKey ? t(feature.disabledKey) : undefined;
  const content = (
    <>
      <Icon name={feature.icon} />
      {!alone && <span>{title}</span>}
    </>
  );
  if (why) {
    const spoken = `${title}: ${why}`;
    return (
      <span aria-disabled="true" data-testid="sidebar-link-disabled" title={alone ? spoken : why} {...(alone ? { role: 'img', 'aria-label': spoken } : {})}>
        {content}
      </span>
    );
  }
  return (
    <NavLink
      to={feature.path}
      // An assistant lives below the list it belongs to: only the page itself is the current one.
      end={group.actions.some((a) => a !== feature && a.path.startsWith(feature.path))}
      className={({ isActive }) => (isActive ? 'active' : undefined)}
      {...(alone ? { 'aria-label': title, title } : {})}
    >
      {content}
    </NavLink>
  );
}

export function Sidebar() {
  const { t } = useI18n();
  const { assets, load } = useAssetsStore();
  const [collapsed, setCollapsed] = useState(isNarrow);
  // Whether it lies over the page.
  const [over, setOver] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void load();
  }, [load]);

  // A window made narrow has no room for it any more; made wide, an open menu stands beside the page.
  useEffect(() => {
    const query = window.matchMedia?.(NARROW);
    const onChange = () => {
      if (query.matches) setCollapsed(true);
      setOver(false);
    };
    query?.addEventListener?.('change', onChange);
    return () => query?.removeEventListener?.('change', onChange);
  }, []);

  const close = () => {
    setCollapsed(true);
    setOver(false);
    toggle.current?.focus();
  };
  useEffect(() => {
    if (!over) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [over]);

  // On the way to a page, by a link, the logo or a search result, also if it is the page one is on.
  const { key } = useLocation();
  const [keySeen, setKeySeen] = useState(key);
  useEffect(() => {
    if (key === keySeen) return;
    setKeySeen(key);
    if (over) close();
  }, [key, keySeen, over]);

  const groups = navigationGroups(assets.length > 0);
  const label = t(over ? 'sidebar_close_aria' : collapsed ? 'sidebar_expand_aria' : 'sidebar_collapse_aria');
  return (
    <>
      {over && <div className="app-sidebar-backdrop" data-testid="sidebar-backdrop" onClick={close} />}
      <nav className="app-sidebar" data-collapsed={collapsed} data-over={over} aria-label={t('sidebar_nav_label')}>
        <div className="app-sidebar-header">
          <Link to="/" className="app-sidebar-logo" aria-label={t('sidebar_logo_home_aria')} data-testid="sidebar-logo-link">
            <img src={logo} alt={t('app_title')} />
          </Link>
          <IconButton
            ref={toggle}
            icon={over ? 'close' : collapsed ? 'menu' : 'collapse'}
            label={label}
            className="app-sidebar-toggle"
            aria-expanded={!collapsed}
            data-testid="sidebar-toggle"
            onClick={() => {
              if (over) return close();
              setOver(collapsed && isNarrow());
              setCollapsed(!collapsed);
            }}
          />
        </div>
        {collapsed ? (
          <ul className="app-sidebar-rail" data-testid="sidebar-rail">
            {groups.map((group) =>
              [...group.features, ...group.actions].map((f, i) => (
                <li key={f.path} data-first={i === 0}>
                  <Entry feature={f} group={group} alone />
                </li>
              )),
            )}
          </ul>
        ) : (
          <div className="app-sidebar-body" data-testid="sidebar-nav">
            <GlobalSearch />
            {groups.map((group) => (
              <div key={group.layer} className="app-sidebar-group" data-layer={group.layer}>
                <h3>
                  {group.step && <span className="app-sidebar-step">{group.step} </span>}
                  {t(group.titleKey)}
                </h3>
                <ul>
                  {[...group.features, ...group.actions].map((f) => (
                    <li key={f.path}>
                      <Entry feature={f} group={group} alone={false} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>
    </>
  );
}
