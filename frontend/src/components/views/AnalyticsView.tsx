import { useMemo, useState } from 'react'
import {
  computeColumnProfile,
  computeGroupBy,
  computePearsonCorrelation,
  detectOutliersIqr,
} from '../../services/analyticsEngine'
import type { DatasetItem, SegmentMetric, TrendPoint } from '../../types/bi'
import { RevenueTrendChart } from '../charts/RevenueTrendChart'
import { SegmentBreakdownChart } from '../charts/SegmentBreakdownChart'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'

interface AnalyticsViewProps {
  activeDataset: DatasetItem | null
  onUploadClick: () => void
  onLoadDemoClick: () => void
}

type SortKey = 'sum' | 'avg' | 'count' | 'min' | 'max'

export function AnalyticsView({
  activeDataset,
  onUploadClick,
  onLoadDemoClick,
}: AnalyticsViewProps) {
  const [selectedMetricCol, setSelectedMetricCol] = useState<string>('')
  const [selectedGroupCol, setSelectedGroupCol] = useState<string>('')
  const [corrColB, setCorrColB] = useState<string>('')
  const [filterText, setFilterText] = useState<string>('')
  const [sortKey, setSortKey] = useState<SortKey>('sum')
  const [sortAsc, setSortAsc] = useState(false)

  const numericCols = useMemo(
    () => activeDataset?.columns.filter((c) => c.type === 'number') ?? [],
    [activeDataset],
  )
  const categoricalCols = useMemo(
    () => activeDataset?.columns.filter((c) => c.type !== 'number') ?? [],
    [activeDataset],
  )

  const metricCol =
    numericCols.find((c) => c.name === selectedMetricCol)?.name ??
    numericCols.find((c) => /total|revenue|amount|price/i.test(c.name))?.name ??
    numericCols[0]?.name ??
    ''

  const groupCol =
    categoricalCols.find((c) => c.name === selectedGroupCol)?.name ??
    categoricalCols.find((c) => /category|region|segment/i.test(c.name))?.name ??
    categoricalCols[0]?.name ??
    activeDataset?.columns[0]?.name ??
    ''

  const secondNumericCol =
    numericCols.find((c) => c.name === corrColB)?.name ??
    numericCols.find((c) => c.name !== metricCol)?.name ??
    metricCol

  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Loaded for Statistical Analytics"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to compute descriptive statistics, correlation coefficients, group-by aggregations, and IQR outliers."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const metricMeta = activeDataset.columns.find((c) => c.name === metricCol)
  const metricProfile = metricMeta
    ? computeColumnProfile(activeDataset.rows, metricMeta)
    : null

  const filteredRows = filterText.trim()
    ? activeDataset.rows.filter((r) =>
        String(r[groupCol] ?? '')
          .toLowerCase()
          .includes(filterText.trim().toLowerCase()),
      )
    : activeDataset.rows

  const groupRows =
    groupCol && metricCol
      ? computeGroupBy(filteredRows, groupCol, metricCol)
      : []

  const sortedGroups = [...groupRows].sort((a, b) => {
    const diff = a[sortKey] - b[sortKey]
    return sortAsc ? diff : -diff
  })

  const correlationR =
    metricCol && secondNumericCol
      ? computePearsonCorrelation(filteredRows, metricCol, secondNumericCol)
      : null

  const labelCol = activeDataset.columns[0]?.name
  const outliers = metricCol
    ? detectOutliersIqr(filteredRows, metricCol, labelCol)
    : []

  const dateCol = activeDataset.columns.find((c) => c.type === 'timestamp')
  const trendSource = dateCol?.name ?? groupCol
  const trendPoints: TrendPoint[] = (() => {
    if (!trendSource || !metricCol) return []
    const grouped = computeGroupBy(filteredRows, trendSource, metricCol)
      .sort((a, b) => a.group.localeCompare(b.group))
      .slice(0, 12)
    const avgAll =
      grouped.reduce((s, g) => s + g.sum, 0) / Math.max(grouped.length, 1)
    return grouped.map((g) => ({
      label: g.group.slice(0, 10),
      actual: Math.round(g.sum),
      target: Math.round(avgAll),
      margin: Number(g.avg.toFixed(1)),
      customers: g.count,
    }))
  })()

  const segmentBars: SegmentMetric[] = sortedGroups.slice(0, 5).map((g, i) => ({
    id: `ana-seg-${i}`,
    name: g.group,
    region: `avg ${g.avg}`,
    revenue: g.sum,
    growthPct: g.avg,
    repeatRatePct: g.min,
    grossMarginPct: g.max,
    activeAccounts: g.count,
  }))

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((p) => !p)
    else {
      setSortKey(key)
      setSortAsc(false)
    }
  }

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            All descriptive statistics, correlations, aggregations, and outliers
            below are calculated live from <code>{activeDataset.name}</code>.
          </span>
        </div>
      )}

      <div className="toolbar-row">
        <div className="toolbar-row__right">
          <label className="form-inline-label">
            <span>Metric Column</span>
            <select
              className="select-control"
              value={metricCol}
              onChange={(e) => setSelectedMetricCol(e.target.value)}
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="form-inline-label">
            <span>Group By</span>
            <select
              className="select-control"
              value={groupCol}
              onChange={(e) => setSelectedGroupCol(e.target.value)}
            >
              {activeDataset.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="form-inline-label">
            <span>Correlate With</span>
            <select
              className="select-control"
              value={secondNumericCol}
              onChange={(e) => setCorrColB(e.target.value)}
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <input
          type="text"
          className="input-inline input-inline--sm"
          placeholder={`Filter ${groupCol}...`}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          aria-label="Filter group values"
        />
      </div>

      {metricProfile && (
        <section className="insight-summary-strip" aria-label="Descriptive Statistics">
          <div className="summary-stat">
            <span className="summary-stat__label">Mean / Median</span>
            <strong className="summary-stat__value tabular-nums">
              {metricProfile.mean ?? '—'} / {metricProfile.median ?? '—'}
            </strong>
          </div>
          <div className="summary-stat">
            <span className="summary-stat__label">Mode ({metricCol})</span>
            <strong className="summary-stat__value tabular-nums">
              {metricProfile.mode}
            </strong>
          </div>
          <div className="summary-stat">
            <span className="summary-stat__label">Std Dev / Variance</span>
            <strong className="summary-stat__value tabular-nums">
              {metricProfile.stdDev ?? '—'} / {metricProfile.variance ?? '—'}
            </strong>
          </div>
          <div className="summary-stat">
            <span className="summary-stat__label">
              Pearson r ({metricCol} vs {secondNumericCol})
            </span>
            <strong className="summary-stat__value tabular-nums chart-readout__val--accent">
              {correlationR !== null ? correlationR : 'N/A'}
            </strong>
          </div>
        </section>
      )}

      <div className="analytics-grid">
        <RevenueTrendChart
          data={trendPoints}
          title={`Trend Analysis: ${metricCol} over ${trendSource}`}
          subtitle="Computed across ordered records vs. dataset mean"
        />

        <SegmentBreakdownChart
          segments={segmentBars}
          title={`Group-By Summary: ${groupCol}`}
          subtitle={`Aggregated ${metricCol} across ${filteredRows.length} filtered rows`}
        />
      </div>

      <div className="analytics-bottom-grid">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Group-By Aggregation Table</h2>
              <p className="panel__subtitle">
                Grouped by <code>{groupCol}</code> on <code>{metricCol}</code>
              </p>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{groupCol}</th>
                  <th>
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort('count')}
                    >
                      Count {sortKey === 'count' ? (sortAsc ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort('sum')}
                    >
                      Sum {sortKey === 'sum' ? (sortAsc ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort('avg')}
                    >
                      Mean {sortKey === 'avg' ? (sortAsc ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort('min')}
                    >
                      Min {sortKey === 'min' ? (sortAsc ? '↑' : '↓') : ''}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort('max')}
                    >
                      Max {sortKey === 'max' ? (sortAsc ? '↑' : '↓') : ''}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedGroups.map((row) => (
                  <tr key={row.group}>
                    <td className="data-table__strong">{row.group}</td>
                    <td className="tabular-nums">{row.count}</td>
                    <td className="tabular-nums">{row.sum.toLocaleString()}</td>
                    <td className="tabular-nums">{row.avg.toLocaleString()}</td>
                    <td className="tabular-nums">{row.min.toLocaleString()}</td>
                    <td className="tabular-nums">{row.max.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Outlier Detection (IQR 1.5× Rule)</h2>
              <p className="panel__subtitle">
                Values in <code>{metricCol}</code> outside [Q1 − 1.5·IQR, Q3 + 1.5·IQR]
              </p>
            </div>
            <span className="tag-pill tabular-nums">
              {outliers.length} detected
            </span>
          </div>

          {outliers.length === 0 ? (
            <div className="empty-inline">
              No statistical outliers detected in <code>{metricCol}</code> for the
              current filter.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Row #</th>
                    <th>Record</th>
                    <th>Value ({metricCol})</th>
                    <th>Direction</th>
                  </tr>
                </thead>
                <tbody>
                  {outliers.map((out) => (
                    <tr key={`${out.rowIndex}-${out.label}`}>
                      <td className="tabular-nums">{out.rowIndex}</td>
                      <td className="data-table__strong">{out.label}</td>
                      <td className="tabular-nums">{out.value.toLocaleString()}</td>
                      <td>
                        <span className="severity-pill severity-pill--medium">
                          {out.boundType} Outlier
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
