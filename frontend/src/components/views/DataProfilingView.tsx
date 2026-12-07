import { useState } from 'react'
import {
  computeColumnProfile,
  computeDatasetQualitySummary,
} from '../../services/analyticsEngine'
import type { DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'

interface DataProfilingViewProps {
  activeDataset: DatasetItem | null
  onUploadClick: () => void
  onLoadDemoClick: () => void
}

export function DataProfilingView({
  activeDataset,
  onUploadClick,
  onLoadDemoClick,
}: DataProfilingViewProps) {
  const [selectedColumnName, setSelectedColumnName] = useState<string>('')

  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Loaded for Profiling"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to compute column statistics, missing value percentages, and value distributions."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const overview = computeDatasetQualitySummary(
    activeDataset.rows,
    activeDataset.columns,
  )
  const profiles = activeDataset.columns.map((col) =>
    computeColumnProfile(activeDataset.rows, col),
  )

  const selectedProfile =
    profiles.find((p) => p.name === selectedColumnName) ?? profiles[0]

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Profiling results below are computed from sample dataset{' '}
            <code>{activeDataset.name}</code>.
          </span>
        </div>
      )}

      <section className="insight-summary-strip" aria-label="Dataset Overview">
        <div className="summary-stat">
          <span className="summary-stat__label">Total Rows</span>
          <strong className="summary-stat__value tabular-nums">
            {overview.totalRows.toLocaleString()}
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Total Columns</span>
          <strong className="summary-stat__value tabular-nums">
            {overview.totalColumns}
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Memory Usage</span>
          <strong className="summary-stat__value tabular-nums">
            {activeDataset.sizeLabel}
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Duplicates / Missing</span>
          <strong className="summary-stat__value tabular-nums">
            {overview.duplicateRows} dup · {overview.missingCells} null
          </strong>
        </div>
      </section>

      <div className="datasets-layout">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Column Profiling</h2>
              <p className="panel__subtitle">
                Select any column to inspect its numerical histogram or categorical frequency
              </p>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Type</th>
                  <th>Non-Null</th>
                  <th>Missing</th>
                  <th>Unique</th>
                  <th>Min</th>
                  <th>Max</th>
                  <th>Mean</th>
                  <th>Median</th>
                  <th>Std Dev</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((prof) => {
                  const isSelected = selectedProfile?.name === prof.name
                  return (
                    <tr
                      key={prof.name}
                      className={isSelected ? 'data-table__row--selected' : ''}
                      onClick={() => setSelectedColumnName(prof.name)}
                    >
                      <td>
                        <code className="schema-col-name">{prof.name}</code>
                      </td>
                      <td>
                        <span className="tag-pill">{prof.type}</span>
                      </td>
                      <td className="tabular-nums">{prof.nonNullCount}</td>
                      <td className="tabular-nums">
                        {prof.missingCount} ({prof.missingPct}%)
                      </td>
                      <td className="tabular-nums">{prof.uniqueCount}</td>
                      <td className="tabular-nums">
                        {prof.min !== null ? prof.min : '—'}
                      </td>
                      <td className="tabular-nums">
                        {prof.max !== null ? prof.max : '—'}
                      </td>
                      <td className="tabular-nums">
                        {prof.mean !== null ? prof.mean : '—'}
                      </td>
                      <td className="tabular-nums">
                        {prof.median !== null ? prof.median : '—'}
                      </td>
                      <td className="tabular-nums">
                        {prof.stdDev !== null ? prof.stdDev : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        {selectedProfile && (
          <aside className="panel">
            <div className="panel__header">
              <div>
                <h2 className="panel__title">Column Distribution</h2>
                <p className="panel__subtitle">
                  {selectedProfile.name} ({selectedProfile.type})
                </p>
              </div>
              <span className="tag-pill tabular-nums">
                Mode: {selectedProfile.mode}
              </span>
            </div>

            {selectedProfile.type === 'number' &&
            selectedProfile.histogram.length > 0 ? (
              <div className="compact-list">
                <div className="schema-meta-grid">
                  <div className="schema-meta-box">
                    <span>Q1 / Q3</span>
                    <strong className="tabular-nums">
                      {selectedProfile.q1} / {selectedProfile.q3}
                    </strong>
                  </div>
                  <div className="schema-meta-box">
                    <span>Variance</span>
                    <strong className="tabular-nums">
                      {selectedProfile.variance}
                    </strong>
                  </div>
                </div>

                {selectedProfile.histogram.map((bin) => {
                  const maxBin = Math.max(
                    ...selectedProfile.histogram.map((b) => b.count),
                    1,
                  )
                  const widthPct = (bin.count / maxBin) * 100
                  return (
                    <div key={bin.label} className="segment-bar-row">
                      <div className="segment-bar-row__top">
                        <span className="segment-bar-row__name tabular-nums">
                          {bin.label}
                        </span>
                        <span className="segment-bar-row__arr tabular-nums">
                          {bin.count} rows
                        </span>
                      </div>
                      <div className="segment-bar-row__track">
                        <div
                          className="segment-bar-row__fill"
                          style={{ width: `${widthPct.toFixed(1)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="compact-list">
                {selectedProfile.topValues.map((item) => (
                  <div key={item.value} className="segment-bar-row">
                    <div className="segment-bar-row__top">
                      <span className="segment-bar-row__name">{item.value}</span>
                      <span className="segment-bar-row__stats tabular-nums">
                        <span className="segment-bar-row__arr">{item.count}</span>
                        <span className="segment-bar-row__share">
                          ({item.pct}%)
                        </span>
                      </span>
                    </div>
                    <div className="segment-bar-row__track">
                      <div
                        className="segment-bar-row__fill"
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
