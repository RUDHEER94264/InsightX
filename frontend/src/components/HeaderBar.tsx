import type { DatasetItem, NavSection } from '../types/bi'
import { DemoBadge } from './common/DemoBadge'
import { DownloadIcon, PlayIcon, SidebarToggleIcon, UploadIcon } from './Icons'

interface HeaderBarProps {
  activeSection: NavSection
  activeDataset: DatasetItem | null
  datasets: DatasetItem[]
  onSelectDataset: (id: string) => void
  onOpenMobileSidebar: () => void
  onPrimaryAction: () => void
}

const SECTION_META: Record<
  NavSection,
  { title: string; description: string; actionLabel: string }
> = {
  overview: {
    title: 'Overview',
    description: 'Dataset inventory, quality metrics, and profiling highlights',
    actionLabel: 'Upload Dataset',
  },
  datasets: {
    title: 'Dataset Explorer',
    description: 'Upload CSV/Excel files, inspect schemas, and preview records',
    actionLabel: 'Upload CSV / Excel',
  },
  profiling: {
    title: 'Data Profiling',
    description: 'Column distributions, null diagnostics, and descriptive statistics',
    actionLabel: 'Export Profile CSV',
  },
  cleaning: {
    title: 'Data Cleaning',
    description: 'Preview and apply deduplication, imputation, and type conversions',
    actionLabel: 'Export Cleaned CSV',
  },
  analytics: {
    title: 'Analytics',
    description: 'Descriptive statistics, correlation, group-by, and outlier analysis',
    actionLabel: 'Export Summary CSV',
  },
  visualizations: {
    title: 'Visualizations',
    description: 'Interactive chart builder across bar, line, scatter, box, and heatmap views',
    actionLabel: 'Export Chart SVG',
  },
  sql: {
    title: 'SQL Workspace',
    description: 'Write and inspect analytical SQL queries against active schemas',
    actionLabel: 'Execute Query',
  },
  reports: {
    title: 'Reports',
    description: 'Dataset summaries, quality audits, and CSV/Excel/PDF exports',
    actionLabel: 'Export Summary CSV',
  },
}

export function HeaderBar({
  activeSection,
  activeDataset,
  datasets,
  onSelectDataset,
  onOpenMobileSidebar,
  onPrimaryAction,
}: HeaderBarProps) {
  const meta = SECTION_META[activeSection]

  const renderActionIcon = () => {
    if (activeSection === 'overview' || activeSection === 'datasets') {
      return <UploadIcon size={15} />
    }
    if (activeSection === 'sql') {
      return <PlayIcon size={14} />
    }
    return <DownloadIcon size={15} />
  }

  return (
    <header className="topbar">
      <div className="topbar__left">
        <button
          type="button"
          className="icon-button topbar__mobile-trigger"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
        >
          <SidebarToggleIcon size={17} />
        </button>

        <div>
          <div className="topbar__title-row">
            <h1 className="topbar__title">{meta.title}</h1>
            {activeDataset ? (
              <span className="topbar__dataset-pill" title="Active Dataset">
                <span className="status-dot status-dot--accent" />
                {activeDataset.name}
              </span>
            ) : (
              <span className="topbar__dataset-pill" title="No Dataset Selected">
                No dataset loaded
              </span>
            )}
            {activeDataset?.origin === 'demo' && <DemoBadge />}
          </div>
          <p className="topbar__subtitle">{meta.description}</p>
        </div>
      </div>

      <div className="topbar__controls">
        {datasets.length > 0 && (
          <>
            <label className="sr-only" htmlFor="active-dataset-select">
              Active Dataset
            </label>
            <select
              id="active-dataset-select"
              className="select-control"
              value={activeDataset?.id ?? ''}
              onChange={(e) => onSelectDataset(e.target.value)}
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.origin === 'demo' ? `[DEMO] ${ds.name}` : ds.name}
                </option>
              ))}
            </select>
          </>
        )}

        <button
          type="button"
          className="btn-primary"
          onClick={onPrimaryAction}
        >
          {renderActionIcon()}
          <span>{meta.actionLabel}</span>
        </button>
      </div>
    </header>
  )
}
