import { useMemo, useRef, useState } from 'react'
import { triggerFileDownload } from '../../services/datasetParser'
import type { DatasetItem } from '../../types/bi'
import {
  DynamicChartRenderer,
  type ChartKind,
} from '../charts/DynamicChartRenderer'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'
import { DownloadIcon } from '../Icons'

interface VisualizationsViewProps {
  datasets: DatasetItem[]
  activeDataset: DatasetItem | null
  onSelectDataset: (id: string) => void
  onUploadClick: () => void
  onLoadDemoClick: () => void
  onExportChartNotify: (message: string) => void
}

const CHART_TYPES: Array<{ id: ChartKind; label: string }> = [
  { id: 'bar', label: 'Bar' },
  { id: 'line', label: 'Line' },
  { id: 'pie', label: 'Pie' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'boxplot', label: 'Box Plot' },
  { id: 'heatmap', label: 'Heatmap' },
]

export function VisualizationsView({
  datasets,
  activeDataset,
  onSelectDataset,
  onUploadClick,
  onLoadDemoClick,
  onExportChartNotify,
}: VisualizationsViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [chartType, setChartType] = useState<ChartKind>('bar')
  const [xColumnOverride, setXColumnOverride] = useState<string>('')
  const [yColumnOverride, setYColumnOverride] = useState<string>('')
  const [groupOverride, setGroupOverride] = useState<string>('')
  const [aggregation, setAggregation] = useState<'sum' | 'avg' | 'count'>('sum')
  const [filterColumn, setFilterColumn] = useState<string>('')
  const [filterValue, setFilterValue] = useState<string>('ALL')

  const columns = activeDataset?.columns ?? []
  const numericCols = columns.filter((c) => c.type === 'number')
  const catCols = columns.filter((c) => c.type !== 'number')

  const xColumn =
    columns.find((c) => c.name === xColumnOverride)?.name ??
    (chartType === 'scatter'
      ? numericCols[0]?.name
      : catCols.find((c) => /category|region|segment/i.test(c.name))?.name ??
        catCols[0]?.name) ??
    columns[0]?.name ??
    ''

  const yColumn =
    columns.find((c) => c.name === yColumnOverride)?.name ??
    numericCols.find((c) => /total|revenue|amount|price/i.test(c.name))?.name ??
    numericCols[0]?.name ??
    columns[0]?.name ??
    ''

  const groupColumn =
    columns.find((c) => c.name === groupOverride)?.name ??
    catCols.find((c) => c.name !== xColumn)?.name ??
    catCols[0]?.name ??
    columns[0]?.name ??
    ''

  const activeFilterCol =
    columns.find((c) => c.name === filterColumn)?.name ??
    catCols[0]?.name ??
    ''

  const filterOptions = useMemo(() => {
    if (!activeDataset || !activeFilterCol) return []
    return Array.from(
      new Set(
        activeDataset.rows.map((r) => String(r[activeFilterCol] ?? '(Missing)')),
      ),
    )
  }, [activeDataset, activeFilterCol])

  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Loaded for Visualizations"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to build bar, line, pie, scatter, histogram, box plot, and heatmap charts."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const filteredRows =
    filterValue === 'ALL' || !activeFilterCol
      ? activeDataset.rows
      : activeDataset.rows.filter(
          (r) => String(r[activeFilterCol] ?? '(Missing)') === filterValue,
        )

  const handleExportSvg = () => {
    if (!svgRef.current) return
    const serializer = new XMLSerializer()
    const svgString = serializer.serializeToString(svgRef.current)
    const filename = `${activeDataset.name}_${chartType}_chart.svg`
    triggerFileDownload(filename, svgString, 'image/svg+xml;charset=utf-8;')
    onExportChartNotify(`Exported ${filename}`)
  }

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Chart values are plotted from sample dataset{' '}
            <code>{activeDataset.name}</code>.
          </span>
        </div>
      )}

      <section className="panel">
        <div className="panel__header">
          <div>
            <h2 className="panel__title">Chart Builder</h2>
            <p className="panel__subtitle">
              Configure dataset, chart type, axes, aggregation, and interactive filter
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExportSvg}
          >
            <DownloadIcon size={14} />
            <span>Export SVG</span>
          </button>
        </div>

        <div className="segmented-control" role="group" aria-label="Chart Type">
          {CHART_TYPES.map((ct) => (
            <button
              key={ct.id}
              type="button"
              className={`segmented-control__btn ${
                chartType === ct.id ? 'segmented-control__btn--active' : ''
              }`}
              onClick={() => setChartType(ct.id)}
            >
              {ct.label}
            </button>
          ))}
        </div>

        <div className="viz-controls-grid">
          <label className="form-field">
            <span>Dataset</span>
            <select
              value={activeDataset.id}
              onChange={(e) => onSelectDataset(e.target.value)}
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.origin === 'demo' ? `[DEMO] ${ds.name}` : ds.name}
                </option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>X-Axis / Dimension</span>
            <select
              value={xColumn}
              onChange={(e) => setXColumnOverride(e.target.value)}
            >
              {columns.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name} ({col.type})
                </option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>Y-Axis / Measure</span>
            <select
              value={yColumn}
              onChange={(e) => setYColumnOverride(e.target.value)}
            >
              {columns.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name} ({col.type})
                </option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>Group / Row Axis</span>
            <select
              value={groupColumn}
              onChange={(e) => setGroupOverride(e.target.value)}
            >
              {columns.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>Aggregation</span>
            <select
              value={aggregation}
              onChange={(e) =>
                setAggregation(e.target.value as 'sum' | 'avg' | 'count')
              }
            >
              <option value="sum">Sum</option>
              <option value="avg">Average</option>
              <option value="count">Count</option>
            </select>
          </label>

          <label className="form-field">
            <span>Filter ({activeFilterCol || 'Column'})</span>
            <div className="form-row-2">
              <select
                value={activeFilterCol}
                onChange={(e) => {
                  setFilterColumn(e.target.value)
                  setFilterValue('ALL')
                }}
                aria-label="Filter column"
              >
                {columns.map((col) => (
                  <option key={col.name} value={col.name}>
                    {col.name}
                  </option>
                ))}
              </select>
              <select
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                aria-label="Filter value"
              >
                <option value="ALL">All Values</option>
                {filterOptions.map((val) => (
                  <option key={val} value={val}>
                    {val}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </div>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h2 className="panel__title">
              {CHART_TYPES.find((c) => c.id === chartType)?.label} View:{' '}
              {yColumn}
              {chartType !== 'histogram' ? ` by ${xColumn}` : ''}
            </h2>
            <p className="panel__subtitle tabular-nums">
              Plotting {filteredRows.length} of {activeDataset.rows.length} rows
            </p>
          </div>
        </div>

        <DynamicChartRenderer
          rows={filteredRows}
          columns={columns}
          chartType={chartType}
          xColumn={xColumn}
          yColumn={yColumn}
          groupColumn={groupColumn}
          aggregation={aggregation}
          svgRef={svgRef}
        />
      </section>
    </div>
  )
}
