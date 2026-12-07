import type { ComponentType } from 'react'
import type { NavSection } from '../types/bi'
import {
  AnalyticsIcon,
  BrandMarkIcon,
  CleaningIcon,
  DatasetsIcon,
  OverviewIcon,
  ProfilingIcon,
  ReportsIcon,
  SidebarToggleIcon,
  SqlIcon,
  VisualizationsIcon,
} from './Icons'

interface SidebarProps {
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  datasetCount: number
  isDemoActive: boolean
}

interface NavItemConfig {
  id: NavSection
  label: string
  icon: ComponentType<{ size?: number }>
  badge?: string | number
}

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  datasetCount,
  isDemoActive,
}: SidebarProps) {
  const navItems: NavItemConfig[] = [
    { id: 'overview', label: 'Overview', icon: OverviewIcon },
    {
      id: 'datasets',
      label: 'Dataset Explorer',
      icon: DatasetsIcon,
      badge: datasetCount > 0 ? datasetCount : undefined,
    },
    { id: 'profiling', label: 'Data Profiling', icon: ProfilingIcon },
    { id: 'cleaning', label: 'Data Cleaning', icon: CleaningIcon },
    { id: 'analytics', label: 'Analytics', icon: AnalyticsIcon },
    { id: 'visualizations', label: 'Visualizations', icon: VisualizationsIcon },
    { id: 'sql', label: 'SQL Workspace', icon: SqlIcon },
    { id: 'reports', label: 'Reports', icon: ReportsIcon },
  ]

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section)
    onCloseMobile()
  }

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar ${collapsed ? 'sidebar--collapsed' : ''} ${
          mobileOpen ? 'sidebar--mobile-open' : ''
        }`}
        aria-label="Primary Navigation"
      >
        <div className="sidebar__top">
          <div className="sidebar__brand">
            <span className="sidebar__logo" aria-hidden="true">
              <BrandMarkIcon size={18} />
            </span>
            {!collapsed && (
              <div className="sidebar__brand-text">
                <span className="sidebar__brand-name">InsightX</span>
                <span className="sidebar__brand-sub">Analytics Platform</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-button sidebar__collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <SidebarToggleIcon size={16} />
          </button>
        </div>

        {!collapsed && (
          <div className="sidebar__workspace-box">
            <span className="sidebar__workspace-label">Workspace</span>
            <div className="sidebar__workspace-row">
              <span className="sidebar__workspace-name">
                {isDemoActive ? 'Demo Workspace' : 'Dataset Workspace'}
              </span>
              <span className="status-dot status-dot--accent" title="Ready" />
            </div>
          </div>
        )}

        <nav className="sidebar__nav">
          {!collapsed && <span className="sidebar__section-label">Workspace</span>}
          <ul className="sidebar__list">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = activeSection === item.id

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`sidebar__nav-item ${
                      isActive ? 'sidebar__nav-item--active' : ''
                    }`}
                    onClick={() => handleNavClick(item.id)}
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon size={17} />
                    {!collapsed && (
                      <>
                        <span className="sidebar__nav-label">{item.label}</span>
                        {item.badge !== undefined && (
                          <span className="sidebar__badge tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__engine-card">
            <div className="sidebar__engine-row">
              <span className="status-dot status-dot--accent" />
              {!collapsed && (
                <span className="sidebar__engine-title">Analytics Core</span>
              )}
            </div>
            {!collapsed && (
              <p className="sidebar__engine-meta">
                Client profiling · FastAPI pending
              </p>
            )}
          </div>

          <div className="sidebar__user">
            <div className="sidebar__avatar" aria-hidden="true">
              IX
            </div>
            {!collapsed && (
              <div className="sidebar__user-meta">
                <span className="sidebar__user-name">Data Analyst</span>
                <span className="sidebar__user-role">Workspace</span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}
