import { useMemo, useState } from 'react'
import {
  computeDatasetQualitySummary,
  previewCleaningOperations,
  type CleaningOperationConfig,
  type TargetColumnType,
} from '../../services/analyticsEngine'
import type { DataRow, DatasetColumn, DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'
import { CheckIcon, RefreshIcon } from '../Icons'

interface DataCleaningViewProps {
  activeDataset: DatasetItem | null
  onApplyCleaningCopy: (
    sourceDataset: DatasetItem,
    cleanedColumns: DatasetColumn[],
    cleanedRows: DataRow[],
    summaryText: string,
  ) => void
  onUploadClick: () => void
  onLoadDemoClick: () => void
}

export function DataCleaningView({
  activeDataset,
  onApplyCleaningCopy,
  onUploadClick,
  onLoadDemoClick,
}: DataCleaningViewProps) {
  const [selectedColumns, setSelectedColumns] = useState<string[] | null>(null)
  const [removeDuplicates, setRemoveDuplicates] = useState(true)
  const [trimWhitespace, setTrimWhitespace] = useState(true)
  const [removeRowsWithMissing, setRemoveRowsWithMissing] = useState(false)
  const [numericFillStrategy, setNumericFillStrategy] =
    useState<CleaningOperationConfig['numericFillStrategy']>('median')
  const [applyCategoricalFill, setApplyCategoricalFill] = useState(true)
  const [categoricalFillValue, setCategoricalFillValue] = useState('Unknown')
  const [typeConversions, setTypeConversions] = useState<
    Record<string, TargetColumnType>
  >({})
  const [previewGenerated, setPreviewGenerated] = useState(false)

  const activeSelectedCols = useMemo(() => {
    if (!activeDataset) return []
    if (selectedColumns) {
      const valid = selectedColumns.filter((name) =>
        activeDataset.columns.some((c) => c.name === name),
      )
      if (valid.length > 0) return valid
    }
    return activeDataset.columns.map((c) => c.name)
  }, [activeDataset, selectedColumns])

  const preview = useMemo(() => {
    if (!activeDataset) return null
    return previewCleaningOperations(activeDataset, {
      selectedColumns: activeSelectedCols,
      removeDuplicates,
      trimWhitespace,
      removeRowsWithMissing,
      numericFillStrategy,
      categoricalFillValue,
      applyCategoricalFill,
      typeConversions,
    })
  }, [
    activeDataset,
    activeSelectedCols,
    removeDuplicates,
    trimWhitespace,
    removeRowsWithMissing,
    numericFillStrategy,
    categoricalFillValue,
    applyCategoricalFill,
    typeConversions,
  ])

  if (!activeDataset || !preview) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Loaded for Cleaning"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to detect missing values, remove duplicates, convert types, and preview transformations safely."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const currentQuality = computeDatasetQualitySummary(
    activeDataset.rows,
    activeDataset.columns,
  )

  const toggleColumn = (name: string) => {
    setPreviewGenerated(false)
    const set = new Set(activeSelectedCols)
    if (set.has(name)) {
      if (set.size > 1) set.delete(name)
    } else {
      set.add(name)
    }
    setSelectedColumns(Array.from(set))
  }

  const handleReset = () => {
    setSelectedColumns(activeDataset.columns.map((c) => c.name))
    setRemoveDuplicates(false)
    setTrimWhitespace(false)
    setRemoveRowsWithMissing(false)
    setNumericFillStrategy('none')
    setApplyCategoricalFill(false)
    setTypeConversions({})
    setPreviewGenerated(false)
  }

  const handleConfirmApply = () => {
    const summary =
      preview.audit.length > 0
        ? preview.audit.map((a) => `${a.operation} (${a.affected})`).join(', ')
        : 'No changes required'
    onApplyCleaningCopy(
      activeDataset,
      preview.cleanedColumns,
      preview.cleanedRows,
      summary,
    )
    setPreviewGenerated(false)
  }

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Cleaning preview runs non-destructively against{' '}
            <code>{activeDataset.name}</code>. Confirming creates a cleaned
            dataset copy without overwriting the original sample.
          </span>
        </div>
      )}

      <section className="insight-summary-strip" aria-label="Detected Data Issues">
        <div className="summary-stat">
          <span className="summary-stat__label">Original Rows</span>
          <strong className="summary-stat__value tabular-nums">
            {currentQuality.totalRows.toLocaleString()}
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Missing Values</span>
          <strong className="summary-stat__value tabular-nums">
            {currentQuality.missingCells} ({currentQuality.missingPct}%)
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Duplicate Records</span>
          <strong className="summary-stat__value tabular-nums">
            {currentQuality.duplicateRows}
          </strong>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__label">Original Quality</span>
          <strong className="summary-stat__value tabular-nums">
            {currentQuality.qualityScore}%
          </strong>
        </div>
      </section>

      <div className="bottom-grid">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Cleaning Operations</h2>
              <p className="panel__subtitle">
                Configure rules and select target columns before previewing changes
              </p>
            </div>
            <button type="button" className="btn-ghost" onClick={handleReset}>
              <RefreshIcon size={14} />
              <span>Reset Rules</span>
            </button>
          </div>

          <div className="cleaning-rules-list">
            <label className="cleaning-rule-row">
              <input
                type="checkbox"
                checked={removeDuplicates}
                onChange={(e) => {
                  setRemoveDuplicates(e.target.checked)
                  setPreviewGenerated(false)
                }}
              />
              <div>
                <strong>Remove duplicate records</strong>
                <span>
                  Detected {currentQuality.duplicateRows} exact duplicate row(s)
                </span>
              </div>
            </label>

            <label className="cleaning-rule-row">
              <input
                type="checkbox"
                checked={trimWhitespace}
                onChange={(e) => {
                  setTrimWhitespace(e.target.checked)
                  setPreviewGenerated(false)
                }}
              />
              <div>
                <strong>Trim leading &amp; trailing whitespace</strong>
                <span>Normalizes string values in selected columns</span>
              </div>
            </label>

            <div className="cleaning-rule-box">
              <div className="cleaning-rule-box__top">
                <strong>Fill missing numerical values</strong>
                <select
                  className="select-control"
                  value={numericFillStrategy}
                  onChange={(e) => {
                    setNumericFillStrategy(
                      e.target.value as CleaningOperationConfig['numericFillStrategy'],
                    )
                    setPreviewGenerated(false)
                  }}
                >
                  <option value="none">Do not fill</option>
                  <option value="median">Column Median</option>
                  <option value="mean">Column Mean</option>
                  <option value="zero">Zero (0)</option>
                </select>
              </div>
            </div>

            <div className="cleaning-rule-box">
              <label className="cleaning-rule-row cleaning-rule-row--inline">
                <input
                  type="checkbox"
                  checked={applyCategoricalFill}
                  onChange={(e) => {
                    setApplyCategoricalFill(e.target.checked)
                    setPreviewGenerated(false)
                  }}
                />
                <strong>Fill missing categorical values</strong>
              </label>
              {applyCategoricalFill && (
                <input
                  type="text"
                  className="input-inline"
                  value={categoricalFillValue}
                  onChange={(e) => {
                    setCategoricalFillValue(e.target.value)
                    setPreviewGenerated(false)
                  }}
                  placeholder="Replacement value (e.g. Unknown)"
                  aria-label="Categorical replacement value"
                />
              )}
            </div>

            <label className="cleaning-rule-row">
              <input
                type="checkbox"
                checked={removeRowsWithMissing}
                onChange={(e) => {
                  setRemoveRowsWithMissing(e.target.checked)
                  setPreviewGenerated(false)
                }}
              />
              <div>
                <strong>Remove rows with remaining missing values</strong>
                <span>Drops rows containing null values in selected columns</span>
              </div>
            </label>
          </div>

          <div className="cleaning-columns-section">
            <span className="sidebar__section-label">
              Target Columns &amp; Type Conversion ({activeSelectedCols.length}/
              {activeDataset.columns.length})
            </span>
            <div className="schema-list">
              {activeDataset.columns.map((col) => {
                const checked = activeSelectedCols.includes(col.name)
                const targetType = typeConversions[col.name] ?? col.type
                return (
                  <div key={col.name} className="schema-row">
                    <label className="cleaning-col-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(col.name)}
                      />
                      <code className="schema-col-name">{col.name}</code>
                    </label>
                    <select
                      className="select-control"
                      value={targetType}
                      aria-label={`Data type for ${col.name}`}
                      onChange={(e) => {
                        setTypeConversions((prev) => ({
                          ...prev,
                          [col.name]: e.target.value as TargetColumnType,
                        }))
                        setPreviewGenerated(false)
                      }}
                    >
                      <option value="string">string</option>
                      <option value="number">number</option>
                      <option value="timestamp">timestamp</option>
                      <option value="boolean">boolean</option>
                    </select>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="panel__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => setPreviewGenerated(true)}
            >
              Preview Cleaning Operations
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Before &amp; After Summary</h2>
              <p className="panel__subtitle">
                Original dataset remains untouched until you confirm changes
              </p>
            </div>
            {previewGenerated && (
              <button
                type="button"
                className="btn-primary"
                onClick={handleConfirmApply}
              >
                <CheckIcon size={14} />
                <span>Confirm &amp; Save Cleaned Copy</span>
              </button>
            )}
          </div>

          <div className="schema-meta-grid">
            <div className="schema-meta-box">
              <span>Rows (Before → After)</span>
              <strong className="tabular-nums">
                {preview.before.totalRows} → {preview.after.totalRows}
              </strong>
            </div>
            <div className="schema-meta-box">
              <span>Missing Cells (Before → After)</span>
              <strong className="tabular-nums">
                {preview.before.missingCells} → {preview.after.missingCells}
              </strong>
            </div>
            <div className="schema-meta-box">
              <span>Duplicates (Before → After)</span>
              <strong className="tabular-nums">
                {preview.before.duplicateRows} → {preview.after.duplicateRows}
              </strong>
            </div>
            <div className="schema-meta-box">
              <span>Quality Score (Before → After)</span>
              <strong className="tabular-nums chart-readout__val--accent">
                {preview.before.qualityScore}% → {preview.after.qualityScore}%
              </strong>
            </div>
          </div>

          <div className="compact-list">
            {preview.audit.length === 0 ? (
              <div className="empty-inline">
                No transformations triggered by current rule selection.
              </div>
            ) : (
              preview.audit.map((entry) => (
                <div key={entry.operation} className="insight-compact-card">
                  <div className="insight-compact-card__top">
                    <strong className="insight-compact-card__title">
                      {entry.operation}
                    </strong>
                    <span className="delta-pill delta-pill--positive tabular-nums">
                      {entry.affected} affected
                    </span>
                  </div>
                  <p className="insight-compact-card__desc">{entry.details}</p>
                </div>
              ))
            )}
          </div>

          {!previewGenerated ? (
            <div className="empty-inline">
              Click <strong>Preview Cleaning Operations</strong> to inspect the
              resulting rows and enable confirmation.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {preview.cleanedColumns.slice(0, 6).map((col) => (
                      <th key={col.name}>{col.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.cleanedRows.slice(0, 8).map((row, idx) => (
                    <tr key={idx}>
                      {preview.cleanedColumns.slice(0, 6).map((col) => (
                        <td key={col.name} className="tabular-nums">
                          {row[col.name] === null || row[col.name] === ''
                            ? 'NULL'
                            : String(row[col.name])}
                        </td>
                      ))}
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
