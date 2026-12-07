import { useEffect, useMemo, useState } from 'react'
import {
  computeColumnProfile,
  computeDatasetQualitySummary,
} from '../../services/analyticsEngine'
import {
  fetchColumnProfileFromBackend,
  fetchDatasetProfileFromBackend,
  type BackendColumnProfileResponse,
  type BackendDatasetProfileResponse,
  type BackendDetectedColumnType,
} from '../../services/apiClient'
import type { DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'

interface DataProfilingViewProps {
  datasets: DatasetItem[]
  activeDataset: DatasetItem | null
  onSelectDataset: (id: string) => void
  onUploadClick: () => void
  onLoadDemoClick: () => void
}

function mapDemoType(
  colType: 'string' | 'number' | 'timestamp' | 'boolean',
): BackendDetectedColumnType {
  if (colType === 'number') return 'numeric'
  if (colType === 'timestamp') return 'date'
  if (colType === 'boolean') return 'boolean'
  return 'categorical'
}

function buildLocalProfileForDemo(
  dataset: DatasetItem,
  binCount: number,
): BackendDatasetProfileResponse {
  const quality = computeDatasetQualitySummary(dataset.rows, dataset.columns)
  const totalCells = quality.totalRows * quality.totalColumns
  const dupPct =
    quality.totalRows > 0
      ? Number(((quality.duplicateRows / quality.totalRows) * 100).toFixed(2))
      : 0

  const numericColumns: string[] = []
  const categoricalColumns: string[] = []
  const dateColumns: string[] = []
  const booleanColumns: string[] = []

  const columns: BackendColumnProfileResponse[] = dataset.columns.map((col) => {
    const prof = computeColumnProfile(dataset.rows, col)
    const detectedType = mapDemoType(col.type)
    const uniquePct =
      prof.nonNullCount > 0
        ? Number(((prof.uniqueCount / prof.nonNullCount) * 100).toFixed(2))
        : 0

    if (detectedType === 'numeric') numericColumns.push(col.name)
    else if (detectedType === 'date') dateColumns.push(col.name)
    else if (detectedType === 'boolean') booleanColumns.push(col.name)
    else categoricalColumns.push(col.name)

    const nonNullStrings = dataset.rows
      .map((r) => r[col.name])
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')

    const freqMap = new Map<string, number>()
    nonNullStrings.forEach((v) => {
      const key = String(v)
      freqMap.set(key, (freqMap.get(key) ?? 0) + 1)
    })
    const top10 = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([value, count]) => ({
        value,
        count,
        percentage:
          prof.nonNullCount > 0
            ? Number(((count / prof.nonNullCount) * 100).toFixed(2))
            : 0,
      }))

    let numericStats: BackendColumnProfileResponse['numeric_stats'] = null
    let histogram: BackendColumnProfileResponse['histogram'] = null

    if (detectedType === 'numeric') {
      const nums = nonNullStrings
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b)

      if (nums.length > 0) {
        const min = nums[0]
        const max = nums[nums.length - 1]
        const mean = nums.reduce((s, n) => s + n, 0) / nums.length
        const sampleVar =
          nums.length >= 2
            ? nums.reduce((s, n) => s + (n - mean) ** 2, 0) / (nums.length - 1)
            : null
        const sampleStd = sampleVar !== null ? Math.sqrt(sampleVar) : null

        const width = (max - min) / binCount || 1
        const bins = Array.from({ length: min === max ? 1 : binCount }, (_, idx) => {
          const bMin = min + idx * width
          const bMax = idx === binCount - 1 || min === max ? max : min + (idx + 1) * width
          const count = nums.filter((n) =>
            idx === binCount - 1 || min === max
              ? n >= bMin && n <= bMax
              : n >= bMin && n < bMax,
          ).length
          return {
            label: `${bMin.toFixed(1)}–${bMax.toFixed(1)}`,
            bin_min: Number(bMin.toFixed(2)),
            bin_max: Number(bMax.toFixed(2)),
            count,
            percentage: Number(((count / nums.length) * 100).toFixed(2)),
          }
        })

        const modeNum = Number(prof.mode)
        const modeCount = Number.isFinite(modeNum)
          ? nums.filter((n) => n === modeNum).length
          : 0

        numericStats = {
          minimum: prof.min,
          maximum: prof.max,
          mean: prof.mean,
          median: prof.median,
          mode: Number.isFinite(modeNum) ? modeNum : null,
          mode_count: modeCount,
          range:
            prof.max !== null && prof.min !== null
              ? Number((prof.max - prof.min).toFixed(4))
              : null,
          variance: sampleVar !== null ? Number(sampleVar.toFixed(4)) : null,
          standard_deviation:
            sampleStd !== null ? Number(sampleStd.toFixed(4)) : null,
          variance_type: 'sample',
          q1: prof.q1,
          q2: prof.median,
          q3: prof.q3,
          interquartile_range: prof.iqr,
        }
        histogram = {
          bin_count: bins.length,
          minimum: prof.min,
          maximum: prof.max,
          bins,
        }
      }
    }

    let dateStats: BackendColumnProfileResponse['date_stats'] = null
    if (detectedType === 'date') {
      const validDates: Date[] = []
      let invalidCount = 0
      nonNullStrings.forEach((v) => {
        const parsed = new Date(String(v))
        if (Number.isNaN(parsed.getTime())) invalidCount++
        else validDates.push(parsed)
      })
      validDates.sort((a, b) => a.getTime() - b.getTime())
      const earliest = validDates[0]?.toISOString().slice(0, 10) ?? null
      const latest =
        validDates[validDates.length - 1]?.toISOString().slice(0, 10) ?? null
      const days =
        validDates.length >= 2
          ? Math.round(
              (validDates[validDates.length - 1].getTime() -
                validDates[0].getTime()) /
                (1000 * 60 * 60 * 24),
            )
          : validDates.length === 1
            ? 0
            : null
      dateStats = {
        earliest_date: earliest,
        latest_date: latest,
        date_range_days: days,
        date_range_label: days !== null ? `${days} days` : null,
        valid_date_count: validDates.length,
        invalid_date_count: invalidCount,
        missing_date_count: prof.missingCount,
      }
    }

    return {
      dataset_id: dataset.id,
      column_name: col.name,
      detected_type: detectedType,
      total_values: prof.totalRows,
      non_null_count: prof.nonNullCount,
      missing_count: prof.missingCount,
      missing_percentage: prof.missingPct,
      unique_value_count: prof.uniqueCount,
      unique_percentage: uniquePct,
      numeric_stats: numericStats,
      categorical_stats:
        detectedType === 'numeric'
          ? null
          : {
              unique_categories: prof.uniqueCount,
              most_frequent_value: top10[0]?.value ?? null,
              most_frequent_count: top10[0]?.count ?? 0,
              top_values: top10,
              frequency_distribution: top10,
            },
      date_stats: dateStats,
      boolean_stats: null,
      histogram,
    }
  })

  return {
    dataset_id: dataset.id,
    original_filename: dataset.originalFilename ?? dataset.name,
    file_format: 'csv',
    overview: {
      total_rows: quality.totalRows,
      total_columns: quality.totalColumns,
      total_cells: totalCells,
      total_missing_cells: quality.missingCells,
      overall_missing_percentage: quality.missingPct,
      duplicate_row_count: quality.duplicateRows,
      duplicate_percentage: dupPct,
      duplicate_definition:
        'Counts subsequent repeated occurrences after the first occurrence of an identical row.',
      memory_usage_bytes: JSON.stringify(dataset.rows).length,
      memory_usage_label: dataset.sizeLabel,
      numeric_columns: numericColumns,
      categorical_columns: categoricalColumns,
      date_columns: dateColumns,
      boolean_columns: booleanColumns,
    },
    columns,
  }
}

function formatStat(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return Number.isInteger(value) ? value.toLocaleString() : value.toLocaleString(undefined, { maximumFractionDigits: 4 })
}

export function DataProfilingView({
  datasets,
  activeDataset,
  onSelectDataset,
  onUploadClick,
  onLoadDemoClick,
}: DataProfilingViewProps) {
  const [selectedColumnName, setSelectedColumnName] = useState<string>('')
  const [binCount, setBinCount] = useState<number>(10)
  const [retryCount, setRetryCount] = useState<number>(0)
  const [columnRetryCount, setColumnRetryCount] = useState<number>(0)

  const [remoteProfileState, setRemoteProfileState] = useState<{
    key: string
    data: BackendDatasetProfileResponse | null
    error: string | null
  } | null>(null)

  const [remoteColumnState, setRemoteColumnState] = useState<{
    key: string
    data: BackendColumnProfileResponse | null
    error: string | null
  } | null>(null)

  const isBackendDataset =
    activeDataset !== null &&
    activeDataset.origin === 'uploaded' &&
    !activeDataset.isLocalOnly

  const profileKey =
    isBackendDataset && activeDataset
      ? `${activeDataset.id}:${binCount}:${retryCount}`
      : ''

  useEffect(() => {
    if (!activeDataset || !isBackendDataset || !profileKey) return
    let cancelled = false

    const loadProfile = async () => {
      try {
        const result = await fetchDatasetProfileFromBackend(
          activeDataset.id,
          binCount,
          10,
        )
        if (cancelled) return
        setRemoteProfileState({ key: profileKey, data: result, error: null })
      } catch (err) {
        if (cancelled) return
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load dataset profile from FastAPI backend.'
        setRemoteProfileState({ key: profileKey, data: null, error: message })
      }
    }

    void loadProfile()
    return () => {
      cancelled = true
    }
  }, [activeDataset, isBackendDataset, binCount, profileKey])

  const localProfile = useMemo(() => {
    if (!activeDataset || isBackendDataset) return null
    return buildLocalProfileForDemo(activeDataset, binCount)
  }, [activeDataset, isBackendDataset, binCount])

  const activeProfile = isBackendDataset
    ? remoteProfileState?.key === profileKey
      ? remoteProfileState.data
      : null
    : localProfile

  const isLoadingProfile =
    isBackendDataset &&
    Boolean(profileKey) &&
    remoteProfileState?.key !== profileKey

  const profileError =
    isBackendDataset && remoteProfileState?.key === profileKey
      ? remoteProfileState.error
      : null

  const resolvedSelectedColumnName = useMemo(() => {
    if (!activeProfile || activeProfile.columns.length === 0) return ''
    const exists = activeProfile.columns.some(
      (c) => c.column_name === selectedColumnName,
    )
    return exists ? selectedColumnName : activeProfile.columns[0].column_name
  }, [activeProfile, selectedColumnName])

  const columnDetailKey =
    isBackendDataset &&
    activeDataset &&
    activeProfile &&
    resolvedSelectedColumnName
      ? `${activeDataset.id}:${resolvedSelectedColumnName}:${binCount}:${columnRetryCount}`
      : ''

  useEffect(() => {
    if (
      !activeDataset ||
      !isBackendDataset ||
      !resolvedSelectedColumnName ||
      !columnDetailKey
    ) {
      return
    }
    let cancelled = false

    const loadColumnDetail = async () => {
      try {
        const result = await fetchColumnProfileFromBackend(
          activeDataset.id,
          resolvedSelectedColumnName,
          binCount,
          10,
        )
        if (cancelled) return
        setRemoteColumnState({ key: columnDetailKey, data: result, error: null })
      } catch (err) {
        if (cancelled) return
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load column profile details.'
        setRemoteColumnState({
          key: columnDetailKey,
          data: null,
          error: message,
        })
      }
    }

    void loadColumnDetail()
    return () => {
      cancelled = true
    }
  }, [
    activeDataset,
    isBackendDataset,
    resolvedSelectedColumnName,
    binCount,
    columnDetailKey,
  ])

  const selectedProfile = useMemo(() => {
    if (!activeProfile || !resolvedSelectedColumnName) return null
    if (
      isBackendDataset &&
      remoteColumnState?.key === columnDetailKey &&
      remoteColumnState.data
    ) {
      return remoteColumnState.data
    }
    return (
      activeProfile.columns.find(
        (c) => c.column_name === resolvedSelectedColumnName,
      ) ?? null
    )
  }, [
    activeProfile,
    resolvedSelectedColumnName,
    isBackendDataset,
    remoteColumnState,
    columnDetailKey,
  ])

  const isLoadingColumnDetail =
    isBackendDataset &&
    Boolean(columnDetailKey) &&
    remoteColumnState?.key !== columnDetailKey

  const columnDetailError =
    isBackendDataset && remoteColumnState?.key === columnDetailKey
      ? remoteColumnState.error
      : null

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

  const overview = activeProfile?.overview
  const columns = activeProfile?.columns ?? []

  return (
    <div className="workspace-stack">
      <div className="toolbar-row">
        <div className="dataset-name-cell">
          <label className="sr-only" htmlFor="profiling-dataset-select">
            Select dataset to profile
          </label>
          <select
            id="profiling-dataset-select"
            className="select-control"
            value={activeDataset.id}
            onChange={(e) => {
              onSelectDataset(e.target.value)
              setSelectedColumnName('')
            }}
          >
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.origin === 'demo'
                  ? `[DEMO] ${ds.name}`
                  : ds.originalFilename ?? ds.name}
              </option>
            ))}
          </select>

          {activeDataset.origin === 'demo' ? (
            <DemoBadge label="DEMO DATA" />
          ) : (
            <span className="tag-pill">
              {(activeDataset.fileFormat ?? 'CSV').toUpperCase()} · Backend Profiling
            </span>
          )}
        </div>

        <div className="toolbar-row__right">
          <label className="sr-only" htmlFor="profiling-bins-select">
            Histogram bins
          </label>
          <select
            id="profiling-bins-select"
            className="select-control"
            value={binCount}
            onChange={(e) => setBinCount(Number(e.target.value))}
          >
            <option value={5}>5 histogram bins</option>
            <option value={10}>10 histogram bins</option>
            <option value={15}>15 histogram bins</option>
            <option value={20}>20 histogram bins</option>
          </select>
        </div>
      </div>

      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Profiling results below are computed from sample dataset{' '}
            <code>{activeDataset.name}</code>. Upload a dataset to run FastAPI
            server-side profiling.
          </span>
        </div>
      )}

      {profileError && (
        <div className="error-banner" role="alert">
          <span>{profileError}</span>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setRetryCount((c) => c + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {isLoadingProfile ? (
        <div className="empty-inline" role="status">
          <strong>Profiling dataset…</strong>
          <span>
            Computing dataset overview, missing values, duplicates, and column
            statistics on FastAPI backend.
          </span>
        </div>
      ) : !activeProfile || !overview ? (
        <div className="empty-inline">
          <strong>No Profiling Data Available</strong>
          <span>Select a valid uploaded or demo dataset to inspect its profile.</span>
        </div>
      ) : (
        <>
          <section className="insight-summary-strip" aria-label="Dataset Overview">
            <div className="summary-stat">
              <span className="summary-stat__label">Total Rows</span>
              <strong className="summary-stat__value tabular-nums">
                {overview.total_rows.toLocaleString()}
              </strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat__label">Total Columns</span>
              <strong className="summary-stat__value tabular-nums">
                {overview.total_columns}
              </strong>
              <span className="dataset-owner">
                {overview.numeric_columns.length} num ·{' '}
                {overview.categorical_columns.length} cat ·{' '}
                {overview.date_columns.length} date ·{' '}
                {overview.boolean_columns.length} bool
              </span>
            </div>
            <div className="summary-stat">
              <span className="summary-stat__label">Missing Values</span>
              <strong className="summary-stat__value tabular-nums">
                {overview.total_missing_cells.toLocaleString()} (
                {overview.overall_missing_percentage}%)
              </strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat__label">Duplicate Rows</span>
              <strong
                className="summary-stat__value tabular-nums"
                title={overview.duplicate_definition}
              >
                {overview.duplicate_row_count.toLocaleString()} (
                {overview.duplicate_percentage}%)
              </strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat__label">Memory Usage</span>
              <strong className="summary-stat__value tabular-nums">
                {overview.memory_usage_label}
              </strong>
            </div>
          </section>

          <div className="datasets-layout">
            <section className="panel">
              <div className="panel__header">
                <div>
                  <h2 className="panel__title">Column Profiling</h2>
                  <p className="panel__subtitle">
                    Select any column to inspect numerical, categorical, or date
                    statistics and distributions
                  </p>
                </div>
              </div>

              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Column</th>
                      <th>Data Type</th>
                      <th>Non-Null</th>
                      <th>Missing</th>
                      <th>Missing %</th>
                      <th>Unique</th>
                      <th>Mean / Top</th>
                    </tr>
                  </thead>
                  <tbody>
                    {columns.map((prof) => {
                      const isSelected =
                        selectedProfile?.column_name === prof.column_name
                      const quickStat = prof.numeric_stats
                        ? formatStat(prof.numeric_stats.mean)
                        : prof.categorical_stats?.most_frequent_value ?? '—'
                      return (
                        <tr
                          key={prof.column_name}
                          className={isSelected ? 'data-table__row--selected' : ''}
                          onClick={() => setSelectedColumnName(prof.column_name)}
                        >
                          <td>
                            <code className="schema-col-name">
                              {prof.column_name}
                            </code>
                          </td>
                          <td>
                            <span className="tag-pill">{prof.detected_type}</span>
                          </td>
                          <td className="tabular-nums">
                            {prof.non_null_count.toLocaleString()}
                          </td>
                          <td className="tabular-nums">
                            {prof.missing_count.toLocaleString()}
                          </td>
                          <td className="tabular-nums">
                            {prof.missing_percentage}%
                          </td>
                          <td className="tabular-nums">
                            {prof.unique_value_count.toLocaleString()} (
                            {prof.unique_percentage}%)
                          </td>
                          <td className="data-table__muted tabular-nums">
                            {quickStat}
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
                    <h2 className="panel__title">Column Details</h2>
                    <p className="panel__subtitle">
                      {selectedProfile.column_name} ({selectedProfile.detected_type})
                    </p>
                  </div>
                  <select
                    aria-label="Select column for detailed profiling"
                    className="select-control"
                    value={selectedProfile.column_name}
                    onChange={(e) => setSelectedColumnName(e.target.value)}
                  >
                    {columns.map((col) => (
                      <option key={col.column_name} value={col.column_name}>
                        {col.column_name}
                      </option>
                    ))}
                  </select>
                </div>

                {columnDetailError && (
                  <div className="error-banner" role="alert">
                    <span>{columnDetailError}</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setColumnRetryCount((c) => c + 1)}
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isLoadingColumnDetail && (
                  <div className="empty-inline" role="status">
                    <span>Refreshing column profile…</span>
                  </div>
                )}

                {selectedProfile.detected_type === 'numeric' &&
                selectedProfile.numeric_stats ? (
                  <div className="compact-list">
                    <div className="schema-meta-grid">
                      <div className="schema-meta-box">
                        <span>Mean / Median</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.mean)} /{' '}
                          {formatStat(selectedProfile.numeric_stats.median)}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Mode (Count)</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.mode)} (
                          {selectedProfile.numeric_stats.mode_count})
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Min / Max</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.minimum)} /{' '}
                          {formatStat(selectedProfile.numeric_stats.maximum)}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Sample Variance</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.variance)}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Sample Std Dev</span>
                        <strong className="tabular-nums">
                          {formatStat(
                            selectedProfile.numeric_stats.standard_deviation,
                          )}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Q1 / Q2 / Q3</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.q1)} /{' '}
                          {formatStat(selectedProfile.numeric_stats.q2)} /{' '}
                          {formatStat(selectedProfile.numeric_stats.q3)}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>IQR</span>
                        <strong className="tabular-nums">
                          {formatStat(
                            selectedProfile.numeric_stats.interquartile_range,
                          )}
                        </strong>
                      </div>
                      <div className="schema-meta-box">
                        <span>Range</span>
                        <strong className="tabular-nums">
                          {formatStat(selectedProfile.numeric_stats.range)}
                        </strong>
                      </div>
                    </div>

                    {selectedProfile.histogram &&
                    selectedProfile.histogram.bins.length > 0 ? (
                      <>
                        <div className="chart-wrapper">
                          <svg
                            className="chart-svg"
                            viewBox="0 0 420 170"
                            role="img"
                            aria-label={`Histogram for ${selectedProfile.column_name}`}
                          >
                            {(() => {
                              const bins = selectedProfile.histogram.bins
                              const maxCount = Math.max(
                                ...bins.map((b) => b.count),
                                1,
                              )
                              const padLeft = 36
                              const padBottom = 24
                              const padTop = 12
                              const plotW = 420 - padLeft - 12
                              const plotH = 170 - padTop - padBottom
                              const slotW = plotW / Math.max(bins.length, 1)
                              const barW = Math.max(8, slotW * 0.7)

                              return (
                                <>
                                  <line
                                    x1={padLeft}
                                    y1={padTop + plotH}
                                    x2={408}
                                    y2={padTop + plotH}
                                    stroke="#333333"
                                    strokeWidth={1}
                                  />
                                  <line
                                    x1={padLeft}
                                    y1={padTop}
                                    x2={padLeft}
                                    y2={padTop + plotH}
                                    stroke="#333333"
                                    strokeWidth={1}
                                  />
                                  <text
                                    x={padLeft - 6}
                                    y={padTop + 8}
                                    textAnchor="end"
                                    fill="#A1A1AA"
                                    fontSize={10}
                                  >
                                    {maxCount}
                                  </text>
                                  <text
                                    x={padLeft - 6}
                                    y={padTop + plotH}
                                    textAnchor="end"
                                    fill="#A1A1AA"
                                    fontSize={10}
                                  >
                                    0
                                  </text>
                                  {bins.map((bin, idx) => {
                                    const barH = (bin.count / maxCount) * plotH
                                    const x =
                                      padLeft + idx * slotW + (slotW - barW) / 2
                                    const y = padTop + plotH - barH
                                    return (
                                      <g key={bin.label}>
                                        <rect
                                          x={x}
                                          y={y}
                                          width={barW}
                                          height={Math.max(1, barH)}
                                          rx={3}
                                          fill="#10A37F"
                                        >
                                          <title>
                                            {bin.label}: {bin.count} rows (
                                            {bin.percentage}%)
                                          </title>
                                        </rect>
                                      </g>
                                    )
                                  })}
                                </>
                              )
                            })()}
                          </svg>
                        </div>

                        {selectedProfile.histogram.bins.map((bin) => {
                          const maxBin = Math.max(
                            ...(selectedProfile.histogram?.bins.map(
                              (b) => b.count,
                            ) ?? [1]),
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
                                  {bin.count} ({bin.percentage}%)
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
                      </>
                    ) : (
                      <div className="empty-inline">
                        <span>No numeric values available for histogram.</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="compact-list">
                    {selectedProfile.date_stats && (
                      <div className="schema-meta-grid">
                        <div className="schema-meta-box">
                          <span>Earliest Date</span>
                          <strong className="tabular-nums">
                            {selectedProfile.date_stats.earliest_date ?? '—'}
                          </strong>
                        </div>
                        <div className="schema-meta-box">
                          <span>Latest Date</span>
                          <strong className="tabular-nums">
                            {selectedProfile.date_stats.latest_date ?? '—'}
                          </strong>
                        </div>
                        <div className="schema-meta-box">
                          <span>Date Range</span>
                          <strong className="tabular-nums">
                            {selectedProfile.date_stats.date_range_label ?? '—'}
                          </strong>
                        </div>
                        <div className="schema-meta-box">
                          <span>Invalid / Missing</span>
                          <strong className="tabular-nums">
                            {selectedProfile.date_stats.invalid_date_count} invalid ·{' '}
                            {selectedProfile.date_stats.missing_date_count} missing
                          </strong>
                        </div>
                      </div>
                    )}

                    {selectedProfile.boolean_stats && (
                      <div className="schema-meta-grid">
                        <div className="schema-meta-box">
                          <span>True</span>
                          <strong className="tabular-nums">
                            {selectedProfile.boolean_stats.true_count} (
                            {selectedProfile.boolean_stats.true_percentage}%)
                          </strong>
                        </div>
                        <div className="schema-meta-box">
                          <span>False</span>
                          <strong className="tabular-nums">
                            {selectedProfile.boolean_stats.false_count} (
                            {selectedProfile.boolean_stats.false_percentage}%)
                          </strong>
                        </div>
                      </div>
                    )}

                    {selectedProfile.categorical_stats && (
                      <>
                        <div className="schema-meta-grid">
                          <div className="schema-meta-box">
                            <span>Unique Categories</span>
                            <strong className="tabular-nums">
                              {selectedProfile.categorical_stats.unique_categories.toLocaleString()}
                            </strong>
                          </div>
                          <div className="schema-meta-box">
                            <span>Most Frequent</span>
                            <strong className="tabular-nums">
                              {selectedProfile.categorical_stats
                                .most_frequent_value ?? '—'}{' '}
                              ({selectedProfile.categorical_stats.most_frequent_count})
                            </strong>
                          </div>
                        </div>

                        {selectedProfile.categorical_stats.top_values.length ===
                        0 ? (
                          <div className="empty-inline">
                            <span>All values in this column are missing.</span>
                          </div>
                        ) : (
                          selectedProfile.categorical_stats.top_values.map(
                            (item) => (
                              <div key={item.value} className="segment-bar-row">
                                <div className="segment-bar-row__top">
                                  <span className="segment-bar-row__name">
                                    {item.value}
                                  </span>
                                  <span className="segment-bar-row__stats tabular-nums">
                                    <span className="segment-bar-row__arr">
                                      {item.count.toLocaleString()}
                                    </span>
                                    <span className="segment-bar-row__share">
                                      ({item.percentage}%)
                                    </span>
                                  </span>
                                </div>
                                <div className="segment-bar-row__track">
                                  <div
                                    className="segment-bar-row__fill"
                                    style={{ width: `${item.percentage}%` }}
                                  />
                                </div>
                              </div>
                            ),
                          )
                        )}
                      </>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>

          <section className="panel">
            <div className="panel__header">
              <div>
                <h2 className="panel__title">Missing-Value Distribution</h2>
                <p className="panel__subtitle">
                  Missing cell counts and percentages across all{' '}
                  {overview.total_columns} columns
                </p>
              </div>
              <span className="tag-pill tabular-nums">
                {overview.total_missing_cells.toLocaleString()} total missing cells
              </span>
            </div>

            <div className="compact-list">
              {columns.map((col) => (
                <div key={col.column_name} className="segment-bar-row">
                  <div className="segment-bar-row__top">
                    <span className="segment-bar-row__name">
                      <code className="schema-col-name">{col.column_name}</code>
                    </span>
                    <span className="segment-bar-row__stats tabular-nums">
                      <span className="segment-bar-row__arr">
                        {col.missing_count.toLocaleString()} null
                      </span>
                      <span className="segment-bar-row__share">
                        ({col.missing_percentage}%)
                      </span>
                    </span>
                  </div>
                  <div className="segment-bar-row__track">
                    <div
                      className="segment-bar-row__fill"
                      style={{ width: `${col.missing_percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
