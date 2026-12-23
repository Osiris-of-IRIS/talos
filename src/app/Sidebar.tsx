// Persistent left-hand navigation: logo (links home) + primary links, collapsible to reclaim
// width on content-heavy editor pages. Decision IDs: ADR-0029, ADR-0081.
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { useAssetsStore } from '@/features/assets/store';
import { navigationGroups } from './navigation';
import { GlobalSearch } from './GlobalSearch';
import logo from '@/assets/logo.png';

/** In a window this narrow the open sidebar takes most of the page: it starts closed there. */
const NARROW = '(max-width: 720px)';

export function Sidebar() {
  const { t } = useI18n();
  const { assets, load } = useAssetsStore();
  const [collapsed, setCollapsed] = useState(() => window.matchMedia?.(NARROW).matches ?? false);

  useEffect(() => {
    void load();
  }, [load]);

  const hasAssets = assets.length > 0;

  return (
    <nav className="app-sidebar" data-collapsed={collapsed} aria-label={t('sidebar_nav_label')}>
      <div className="app-sidebar-header">
        <Link to="/" className="app-sidebar-logo" aria-label={t('sidebar_logo_home_aria')} data-testid="sidebar-logo-link">
          <img src={logo} alt={t('app_title')} />
        </Link>
        <button
          type="button"
          className="app-sidebar-toggle"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-label={t(collapsed ? 'sidebar_expand_aria' : 'sidebar_collapse_aria')}
          title={t(collapsed ? 'sidebar_expand_aria' : 'sidebar_collapse_aria')}
          data-testid="sidebar-toggle"
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>
      {!collapsed && (
        <div className="app-sidebar-body" data-testid="sidebar-nav">
          <GlobalSearch />
          {navigationGroups(hasAssets).map((group) => (
            <div key={group.layer} className="app-sidebar-group" data-layer={group.layer}>
              <h3>
                {group.step && <span className="app-sidebar-step">{group.step} </span>}
                {t(group.titleKey)}
              </h3>
              <ul>
                {[...group.features, ...group.actions].map((f) => (
                  <li key={f.path}>
                    {'disabledKey' in f && typeof f.disabledKey === 'string' ? (
                      <span aria-disabled="true" data-testid="sidebar-link-disabled" title={t(f.disabledKey)}>
                        {t(f.titleKey)}
                      </span>
                    ) : (
                      // An assistant lives below the list it belongs to: only the page itself is the current one.
                      <NavLink to={f.path} end={group.actions.some((x) => x.path.startsWith(f.path) && x !== f)} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                        {t(f.titleKey)}
                      </NavLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </nav>
  );
}
