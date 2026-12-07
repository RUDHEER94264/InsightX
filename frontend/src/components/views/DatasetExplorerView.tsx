import { useEffect, useRef, useState } from 'react'
import { computeDatasetQualitySummary } from '../../services/analyticsEngine'
import { fetchDatasetPreviewFromBackend } from '../../services/apiClient'
import type { DataRow, DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'
import { CheckIcon, SearchIcon, TrashIcon, UploadIcon } from '../Icons'

interface DatasetExplorerViewProps {
  datasets: DatasetItem[]
  activeDataset: DatasetItem | null
  onSelectActiveDataset: (id: string) => void
  onUploadFile: (file: File) => Promise<void>
  onLoadDemoDataset: () => void
  onRemoveDataset: (id: string) => Promise<void> | void
  onSearchBackendDatasets: (searchQuery?: string) => Promise<void>
  isLoadingDatasets: boolean
  datasetsLoadError: string | null
  isUploading: boolean
  uploadProgress: number
  uploadError: string | null
  deletingDatasetId: string | null
  onClearUploadError: () => void
}

export function DatasetExplorerView({
  datasets,
  activeDataset,
  onSelectActiveDataset,
  onUploadFile,
  onLoadDemoDataset,
  onRemoveDataset,
  onSearchBackendDatasets,
  isLoadingDatasets,
  datasetsLoadError,
  isUploading,
  uploadProgress,
  uploadError,
  deletingDatasetId,
  onClearUploadError,
}: DatasetExplorerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const hasMountedRef = useRef(false)
  const [query, setQuery] = useState('')
  const [originFilter, setOriginFilter] = useState<'all' | 'uploaded' | 'demo'>('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const [previewRetryCount, setPreviewRetryCount] = useState(0)
  const [previewState, setPreviewState] = useState<{
    key: string
    rows: DataRow[]
    totalRows: number
    error: string | null
  } | null>(null)

  const uploadedDatasets = datasets.filter((d) => d.origin === 'uploaded')
  const isBackendDataset =
    activeDataset !== null &&
    activeDataset.origin === 'uploaded' &&
    !activeDataset.isLocalOnly

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    const timer = window.setTimeout(() => {
      void onSearchBackendDatasets(query)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [query, onSearchBackendDatasets])

  const remoteTotalRows =
    isBackendDataset &&
    previewState &&
    previewState.key.startsWith(`${activeDataset.id}:`)
      ? previewState.totalRows
      : 0

  const totalPreviewRows = isBackendDataset
    ? remoteTotalRows || activeDataset.records
    : (activeDataset?.rows.length ?? 0)
  const totalPages = Math.max(1, Math.ceil(totalPreviewRows / pageSize))
  const safePage = Math.min(page, totalPages)

  const currentPreviewKey =
    isBackendDataset && activeDataset
      ? `${activeDataset.id}:${safePage}:${pageSize}:${previewRetryCount}`
      : ''

  useEffect(() => {
    if (!activeDataset || !isBackendDataset || !currentPreviewKey) {
      return
    }

    let cancelled = false
    const offset = (safePage - 1) * pageSize

    const fetchPage = async () => {
      try {
        const preview = await fetchDatasetPreviewFromBackend(
          activeDataset.id,
          pageSize,
          offset,
        )
        if (cancelled) return
        setPreviewState({
          key: currentPreviewKey,
          rows: preview.rows,
          totalRows: preview.total_rows,
          error: null,
        })
      } catch (err) {
        if (cancelled) return
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load dataset preview from backend.'
        setPreviewState({
          key: currentPreviewKey,
          rows: [],
          totalRows: activeDataset.records,
          error: message,
        })
      }
    }

    void fetchPage()
    return () => {
      cancelled = true
    }
  }, [activeDataset, isBackendDataset, currentPreviewKey, safePage, pageSize])

  const isLoadingPreview =
    isBackendDataset &&
    Boolean(currentPreviewKey) &&
    previewState?.key !== currentPreviewKey
  const previewError =
    isBackendDataset && previewState?.key === currentPreviewKey
      ? previewState.error
      : null
  const remotePreviewRows =
    isBackendDataset && previewState?.key === currentPreviewKey
      ? previewState.rows
      : []

  const filteredDatasets = datasets.filter((ds) => {
    const matchesQuery =
      ds.name.toLowerCase().includes(query.toLowerCase()) ||
      (ds.originalFilename ?? '').toLowerCase().includes(query.toLowerCase()) ||
      ds.source.toLowerCase().includes(query.toLowerCase()) ||
      ds.owner.toLowerCase().includes(query.toLowerCase())
    const matchesOrigin =
      originFilter === 'all' || ds.origin === originFilter
    return matchesQuery && matchesOrigin
  })

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    onClearUploadError()
    await onUploadFile(file)
    e.target.value = ''
    setPage(1)
  }

  const triggerFilePicker = () => {
    if (isUploading) return
    onClearUploadError()
    fileInputRef.current?.click()
  }

  const pagedRows = isBackendDataset
    ? remotePreviewRows
    : (activeDataset?.rows ?? []).slice(
        (safePage - 1) * pageSize,
        safePage * pageSize,
      )

  const activeQuality = activeDataset
    ? computeDatasetQualitySummary(activeDataset.rows, activeDataset.columns)
    : null

  return (
    <div className="workspace-stack">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx"
        className="sr-only"
        onChange={handleFileChange}
        aria-label="Upload CSV or Excel file"
      />

      {uploadError && (
        <div className="error-banner" role="alert">
          <span>{uploadError}</span>
          <button
            type="button"
            className="btn-ghost"
            onClick={onClearUploadError}
          >
            Dismiss
          </button>
        </div>
      )}

      {datasetsLoadError && (
        <div className="error-banner" role="alert">
          <span>Backend connection issue: {datasetsLoadError}</span>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void onSearchBackendDatasets(query)}
          >
            Retry
          </button>
        </div>
      )}

      {isUploading && (
        <div className="empty-inline" role="status" aria-live="polite">
          <strong>Uploading dataset to FastAPI backend ({uploadProgress}%)</strong>
          <span>Validating file format, extracting schema metadata, and saving to storage…</span>
        </div>
      )}

      {uploadedDatasets.length === 0 && (
        <div className="empty-state-banner">
          <div>
            <div className="dataset-name-cell">
              <strong className="panel__title">No User Dataset Uploaded</strong>
              {activeDataset?.origin === 'demo' && <DemoBadge label="DEMO ACTIVE" />}
            </div>
            <p className="panel__subtitle">
              Upload a <code>.csv</code> or <code>.xlsx</code> file to explore,
              profile, clean, and visualize your own dataset. Sample figures shown
              elsewhere come from the labelled demo dataset.
            </p>
          </div>
          <div className="empty-state-banner__actions">
            <button
              type="button"
              className="btn-primary"
              disabled={isUploading}
              onClick={triggerFilePicker}
            >
              <UploadIcon size={15} />
              <span>{isUploading ? `Uploading (${uploadProgress}%)…` : 'Upload CSV / Excel'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="toolbar-row">
        <div className="search-field">
          <SearchIcon size={15} />
          <input
            type="text"
            placeholder="Search datasets by filename, source, or owner..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search datasets"
          />
        </div>

        <div className="toolbar-row__right">
          <div className="segmented-control" role="group" aria-label="Filter datasets">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'uploaded', label: `Uploaded (${uploadedDatasets.length})` },
                { id: 'demo', label: 'Demo Data' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`segmented-control__btn ${
                  originFilter === opt.id ? 'segmented-control__btn--active' : ''
                }`}
                onClick={() => setOriginFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn-secondary"
            disabled={isUploading}
            onClick={triggerFilePicker}
          >
            <UploadIcon size={14} />
            <span>{isUploading ? `Uploading (${uploadProgress}%)` : 'Upload File'}</span>
          </button>
        </div>
      </div>

      {isLoadingDatasets && filteredDatasets.length === 0 ? (
        <div className="empty-inline" role="status">
          <strong>Loading datasets…</strong>
          <span>Fetching stored dataset metadata from FastAPI backend.</span>
        </div>
      ) : filteredDatasets.length === 0 ? (
        <EmptyState
          title={
            originFilter === 'uploaded'
              ? 'No Uploaded Datasets Yet'
              : 'No Matching Datasets'
          }
          description={
            originFilter === 'uploaded'
              ? 'Upload a CSV or Excel (.xlsx) file to inspect its schema, row count, and preview table.'
              : 'No datasets matched your search filter. Reset your search or load the demo dataset.'
          }
          onUploadClick={triggerFilePicker}
          onLoadDemoClick={onLoadDemoDataset}
          showDemoAction={datasets.every((d) => d.origin !== 'demo')}
        />
      ) : (
        <div className="datasets-layout">
          <section className="panel">
            <div className="panel__header">
              <div>
                <h2 className="panel__title">Datasets</h2>
                <p className="panel__subtitle">
                  {isLoadingDatasets
                    ? 'Syncing dataset inventory from backend…'
                    : 'Select a dataset to preview rows and inspect schema types'}
                </p>
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Dataset Name</th>
                    <th>Source</th>
                    <th>Rows</th>
                    <th>Columns</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDatasets.map((ds) => {
                    const isSelected = activeDataset?.id === ds.id
                    const isDeleting = deletingDatasetId === ds.id
                    return (
                      <tr
                        key={ds.id}
                        className={isSelected ? 'data-table__row--selected' : ''}
                        onClick={() => {
                          onSelectActiveDataset(ds.id)
                          setPage(1)
                        }}
                      >
                        <td>
                          <div className="dataset-name-cell">
                            <span className="data-table__strong">
                              {ds.originalFilename ?? ds.name}
                            </span>
                            {ds.origin === 'demo' ? (
                              <DemoBadge label="DEMO DATA" />
                            ) : (
                              <span className="tag-pill">
                                {ds.fileFormat ? ds.fileFormat.toUpperCase() : 'UPLOADED'}
                              </span>
                            )}
                          </div>
                          <span className="dataset-owner">
                            {ds.sizeLabel} · {ds.lastUpdated}
                          </span>
                        </td>
                        <td className="data-table__muted">{ds.source}</td>
                        <td className="tabular-nums">
                          {ds.records.toLocaleString()}
                        </td>
                        <td className="tabular-nums">{ds.columns.length}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              ds.status === 'Ready'
                                ? 'status-pill--synced'
                                : 'status-pill--warning'
                            }`}
                          >
                            {ds.status}
                          </span>
                        </td>
                        <td>
                          <div
                            className="row-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={isSelected ? 'btn-secondary' : 'btn-ghost'}
                              onClick={() => {
                                onSelectActiveDataset(ds.id)
                                setPage(1)
                              }}
                            >
                              {isSelected ? (
                                <>
                                  <CheckIcon size={13} />
                                  <span>Selected</span>
                                </>
                              ) : (
                                <span>Select</span>
                              )}
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              title="Remove dataset"
                              aria-label={`Remove ${ds.originalFilename ?? ds.name}`}
                              disabled={isDeleting}
                              onClick={() => void onRemoveDataset(ds.id)}
                            >
                              <TrashIcon size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {activeDataset && activeQuality && (
            <aside className="panel">
              <div className="panel__header">
                <div>
                  <div className="dataset-name-cell">
                    <h2 className="panel__title">Schema Inspector</h2>
                    {activeDataset.origin === 'demo' && <DemoBadge label="DEMO" />}
                  </div>
                  <p className="panel__subtitle">
                    {activeDataset.originalFilename ?? activeDataset.name}
                  </p>
                </div>
                <span className="tag-pill">{activeDataset.sizeLabel}</span>
              </div>

              <div className="schema-meta-grid">
                <div className="schema-meta-box">
                  <span>Rows × Columns</span>
                  <strong className="tabular-nums">
                    {activeDataset.records.toLocaleString()} ×{' '}
                    {activeDataset.columns.length}
                  </strong>
                </div>
                <div className="schema-meta-box">
                  <span>Quality Score</span>
                  <strong className="tabular-nums">
                    {activeDataset.rows.length > 0
                      ? `${activeQuality.qualityScore}%`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div className="schema-list">
                {activeDataset.columns.map((col) => (
                  <div key={col.name} className="schema-row">
                    <div>
                      <code className="schema-col-name">{col.name}</code>
                      <span className="schema-col-null tabular-nums">
                        Missing: {col.nullPct}%
                      </span>
                    </div>
                    <span className="tag-pill">{col.type}</span>
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>
      )}

      {activeDataset && (
        <section className="panel">
          <div className="panel__header">
            <div>
              <div className="dataset-name-cell">
                <h2 className="panel__title">Dataset Preview</h2>
                {activeDataset.origin === 'demo' && <DemoBadge />}
              </div>
              <p className="panel__subtitle">
                {totalPreviewRows > 0
                  ? `Showing rows ${(safePage - 1) * pageSize + 1}–${Math.min(
                      safePage * pageSize,
                      totalPreviewRows,
                    )} of ${totalPreviewRows.toLocaleString()} in ${
                      activeDataset.originalFilename ?? activeDataset.name
                    }`
                  : `0 rows in ${activeDataset.originalFilename ?? activeDataset.name}`}
              </p>
            </div>

            <div className="panel__actions">
              <label className="sr-only" htmlFor="preview-page-size">
                Rows per page
              </label>
              <select
                id="preview-page-size"
                className="select-control"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setPage(1)
                }}
              >
                <option value={10}>10 rows</option>
                <option value={25}>25 rows</option>
                <option value={50}>50 rows</option>
              </select>

              <button
                type="button"
                className="btn-secondary"
                disabled={safePage <= 1 || isLoadingPreview}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="tag-pill tabular-nums">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={safePage >= totalPages || isLoadingPreview}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>

          {previewError ? (
            <div className="error-banner" role="alert">
              <span>{previewError}</span>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setPreviewRetryCount((c) => c + 1)}
              >
                Retry
              </button>
            </div>
          ) : isLoadingPreview ? (
            <div className="empty-inline" role="status">
              <strong>Loading preview rows…</strong>
              <span>Fetching paginated records from FastAPI backend.</span>
            </div>
          ) : pagedRows.length === 0 ? (
            <div className="empty-inline">
              <strong>No Preview Rows Available</strong>
              <span>This dataset page returned no records.</span>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {activeDataset.columns.map((col) => (
                      <th key={col.name}>{col.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((row, idx) => (
                    <tr key={(safePage - 1) * pageSize + idx}>
                      <td className="data-table__muted tabular-nums">
                        {(safePage - 1) * pageSize + idx + 1}
                      </td>
                      {activeDataset.columns.map((col) => {
                        const val = row[col.name]
                        const isEmpty =
                          val === null ||
                          val === undefined ||
                          String(val).trim() === ''
                        return (
                          <td
                            key={col.name}
                            className={
                              isEmpty
                                ? 'cell-null'
                                : col.type === 'number'
                                  ? 'tabular-nums'
                                  : ''
                            }
                          >
                            {isEmpty ? 'NULL' : String(val)}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
