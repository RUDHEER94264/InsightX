import type {
  DatasetItem,
  KpiMetric,
  NavSection,
  SegmentMetric,
  TrendPoint,
} from '../../types/bi'
import {
  computeColumnProfile,
  computeDatasetQualitySummary,
  computeGroupBy,
} from '../../services/analyticsEngine'
import { KpiCard } from '../KpiCard'
import { RevenueTrendChart } from '../charts/RevenueTrendChart'
import { SegmentBreakdownChart } from '../charts/SegmentBreakdownChart'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'

interface OverviewViewProps {
  datasets: DatasetItem[]
  activeDataset: DatasetItem | null
  onNavigate: (section: NavSection) => void
  onUploadClick: () => void
  onLoadDemoClick: () => void
  onSelectDataset: (id: string) => void
}

export function OverviewView({
  datasets,
  activeDataset,
  onNavigate,
  onUploadClick,
  onLoadDemoClick,
  onSelectDataset,
}: OverviewViewProps) {
  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Selected"
          description="Upload a CSV or Excel dataset in Dataset Explorer, or load the labelled sample dataset to inspect quality scores, profiling distributions, and analytical charts."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const quality = computeDatasetQualitySummary(
    activeDataset.rows,
    activeDataset.columns,
  )
  const totalRecordsAll = datasets.reduce((sum, ds) => sum + ds.records, 0)
  const totalColsAll = datasets.reduce((sum, ds) => sum + ds.columns.length, 0)

  const numericCols = activeDataset.columns.filter((c) => c.type === 'number')
  const stringCols = activeDataset.columns.filter((c) => c.type === 'string')
  const dateCol = activeDataset.columns.find((c) => c.type === 'timestamp')

  const primaryNumeric =
    numericCols.find((c) => /total|revenue|amount|price|value/i.test(c.name)) ??
    numericCols[0]
  const marginCol = numericCols.find((c) => /margin|pct|rate/i.test(c.name))
  const groupCol =
    stringCols.find((c) => /category|region|segment|department/i.test(c.name)) ??
    stringCols[0] ??
    activeDataset.columns[0]

  const kpis: KpiMetric[] = [
    {
      id: 'total-datasets',
      label: 'Total Datasets',
      value: String(datasets.length),
      delta: `${datasets.filter((d) => d.origin === 'uploaded').length} uploaded`,
      positive: true,
      subtitle:
        activeDataset.origin === 'demo'
          ? 'DEMO DATA active in workspace'
          : 'User uploaded & sample sources',
      sparkline: [1, 1, 1, 1, datasets.length, datasets.length],
    },
    {
      id: 'total-records',
      label: 'Total Records',
      value: totalRecordsAll.toLocaleString(),
      delta: `${activeDataset.records.toLocaleString()} active`,
      positive: true,
      subtitle: `Rows in ${activeDataset.name}`,
      sparkline: [12, 16, 18, 22, 26, Math.max(10, activeDataset.records)],
    },
    {
      id: 'total-columns',
      label: 'Total Columns',
      value: String(totalColsAll),
      delta: `${numericCols.length} numeric`,
      positive: true,
      subtitle: `${stringCols.length} categorical · ${dateCol ? '1 date' : '0 date'}`,
      sparkline: [4, 6, 7, 8, 9, activeDataset.columns.length],
    },
    {
      id: 'quality-score',
      label: 'Data Quality Score',
      value: `${quality.qualityScore.toFixed(1)}%`,
      delta:
        quality.missingCells + quality.duplicateRows === 0
          ? 'Clean'
          : `${quality.missingCells + quality.duplicateRows} issues`,
      positive: quality.qualityScore >= 90,
      subtitle: `${quality.missingCells} missing cells · ${quality.duplicateRows} duplicates`,
      sparkline: [88, 90, 91, 93, 94, quality.qualityScore],
    },
  ]

  // Build trend points from active dataset rows
  const trendSourceCol = dateCol?.name ?? activeDataset.columns[0]?.name
  const trendData: TrendPoint[] = (() => {
    if (!trendSourceCol || !primaryNumeric) return []
    const grouped = computeGroupBy(
      activeDataset.rows,
      trendSourceCol,
      primaryNumeric.name,
    )
    const ordered = [...grouped]
      .sort((a, b) => a.group.localeCompare(b.group))
      .slice(0, 12)
    const meanVal =
      ordered.reduce((s, item) => s + item.sum, 0) / Math.max(ordered.length, 1)

    return ordered.map((item) => {
      const marginAvg = marginCol
        ? computeGroupBy(
            activeDataset.rows.filter(
              (r) => String(r[trendSourceCol] ?? '(Missing)') === item.group,
            ),
            trendSourceCol,
            marginCol.name,
          )[0]?.avg ?? 50
        : 50
      return {
        label: item.group.slice(0, 10),
        actual: Math.round(item.sum),
        target: Math.round(meanVal),
        margin: Number(marginAvg.toFixed(1)),
        customers: item.count,
      }
    })
  })()

  // Build breakdown bars from active dataset group column
  const breakdownMetrics: SegmentMetric[] = (() => {
    if (!groupCol || !primaryNumeric) return []
    const grouped = computeGroupBy(
      activeDataset.rows,
      groupCol.name,
      primaryNumeric.name,
    ).slice(0, 5)
    const total = grouped.reduce((s, g) => s + g.sum, 0) || 1
    return grouped.map((g, idx) => ({
      id: `grp-${idx}`,
      name: g.group,
      region: `${g.count} rows`,
      revenue: g.sum,
      growthPct: Number(((g.sum / total) * 100).toFixed(1)),
      repeatRatePct: 0,
      grossMarginPct: g.avg,
      activeAccounts: g.count,
    }))
  })()

  // Column profiling highlights
  const columnProfiles = activeDataset.columns
    .slice(0, 4)
    .map((col) => computeColumnProfile(activeDataset.rows, col))

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Displaying metrics computed from the sample dataset{' '}
            <code>{activeDataset.name}</code> ({activeDataset.records} records).
            Upload a CSV or Excel file in Dataset Explorer to analyze your own data.
          </span>
        </div>
      )}

      <section className="kpi-grid" aria-label="Dataset Overview Metrics">
        {kpis.map((metric) => (
          <KpiCard key={metric.id} metric={metric} />
        ))}
      </section>

      <div className="analytics-grid">
        <RevenueTrendChart
          data={trendData}
          title={
            primaryNumeric
              ? `${primaryNumeric.name} by ${trendSourceCol}`
              : 'Dataset Series Overview'
          }
          subtitle="Aggregated directly from active dataset records vs. period average"
        />

        <SegmentBreakdownChart
          segments={breakdownMetrics}
          title={
            groupCol && primaryNumeric
              ? `${primaryNumeric.name} by ${groupCol.name}`
              : 'Category Distribution'
          }
          subtitle={
            activeDataset.origin === 'demo'
              ? 'DEMO DATA · Share of total across grouped records'
              : 'Share of total across grouped records'
          }
        />
      </div>

      <div className="bottom-grid">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Data Profiling Summary</h2>
              <p className="panel__subtitle">
                Column completeness, uniqueness, and range diagnostics for{' '}
                {activeDataset.name}
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onNavigate('profiling')}
            >
              Open Profiler
            </button>
          </div>

          <div className="compact-list">
            {columnProfiles.map((prof) => (
              <div key={prof.name} className="insight-compact-card">
                <div className="insight-compact-card__top">
                  <div className="insight-compact-card__tags">
                    <code className="schema-col-name">{prof.name}</code>
                    <span className="tag-pill">{prof.type}</span>
                  </div>
                  <span className="insight-compact-card__impact tabular-nums">
                    {prof.uniqueCount} unique
                  </span>
                </div>
                <p className="insight-compact-card__desc tabular-nums">
                  Non-null: {prof.nonNullCount}/{prof.totalRows} · Missing:{' '}
                  {prof.missingCount} ({prof.missingPct}%)
                  {prof.mean !== null
                    ? ` · Mean: ${prof.mean} · Range: ${prof.min}–${prof.max}`
                    : ` · Mode: ${prof.mode}`}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Recent Datasets &amp; Health</h2>
              <p className="panel__subtitle">
                Active workspace tables and cleaning readiness
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onNavigate('datasets')}
            >
              Dataset Explorer
            </button>
          </div>

          <div className="compact-list">
            {datasets.map((ds) => (
              <div key={ds.id} className="report-mini-row">
                <div>
                  <div className="dataset-name-cell">
                    <span className="report-mini-row__title">{ds.name}</span>
                    {ds.origin === 'demo' && <DemoBadge label="DEMO" />}
                  </div>
                  <div className="report-mini-row__meta tabular-nums">
                    {ds.records.toLocaleString()} rows · {ds.columns.length} cols ·{' '}
                    {ds.sizeLabel} · {ds.status}
                  </div>
                </div>
                <button
                  type="button"
                  className={
                    ds.id === activeDataset.id ? 'btn-secondary' : 'btn-ghost'
                  }
                  onClick={() => onSelectDataset(ds.id)}
                >
                  {ds.id === activeDataset.id ? 'Active' : 'Select'}
                </button>
              </div>
            ))}

            <div className="health-strip">
              <div className="health-strip__header">
                <span>Analytical Actions</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigate('cleaning')}
                >
                  Review Data Cleaning
                </button>
              </div>
              <div className="health-strip__items">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onNavigate('analytics')}
                >
                  Statistical Analytics
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onNavigate('visualizations')}
                >
                  Visualizations
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onNavigate('sql')}
                >
                  SQL Workspace
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
