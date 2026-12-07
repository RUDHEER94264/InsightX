import { useRef, useState } from 'react'
import './App.css'
import { HeaderBar } from './components/HeaderBar'
import { Sidebar } from './components/Sidebar'
import { AnalyticsView } from './components/views/AnalyticsView'
import { DataCleaningView } from './components/views/DataCleaningView'
import { DataProfilingView } from './components/views/DataProfilingView'
import { DatasetExplorerView } from './components/views/DatasetExplorerView'
import { OverviewView } from './components/views/OverviewView'
import { ReportsView } from './components/views/ReportsView'
import {
  SqlWorkspaceView,
  type SqlStatusKind,
} from './components/views/SQLWorkspaceView'
import { VisualizationsView } from './components/views/VisualizationsView'
import { createDemoDataset } from './data/mockBiData'
import {
  computeColumnProfile,
  computeDatasetQualitySummary,
} from './services/analyticsEngine'
import { checkSqlBackendAvailability } from './services/apiClient'
import {
  exportRowsToCsv,
  parseUploadedFile,
  triggerFileDownload,
} from './services/datasetParser'
import type { DataRow, DatasetColumn, DatasetItem, NavSection } from './types/bi'

export function App() {
  const globalUploadRef = useRef<HTMLInputElement | null>(null)
  const [activeSection, setActiveSection] = useState<NavSection>('overview')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  const [datasets, setDatasets] = useState<DatasetItem[]>(() => [
    createDemoDataset(),
  ])
  const [activeDatasetId, setActiveDatasetId] = useState<string>(
    'demo-retail-orders-2026',
  )
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [sqlQueryText, setSqlQueryText] = useState<string>(
    'SELECT *\nFROM demo_retail_orders_2026\nLIMIT 25;',
  )
  const [sqlStatus, setSqlStatus] = useState<SqlStatusKind>('idle')
  const [sqlStatusMessage, setSqlStatusMessage] = useState<string>('')
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current))
    }, 3200)
  }

  const activeDataset =
    datasets.find((ds) => ds.id === activeDatasetId) ?? datasets[0] ?? null

  const handleUploadFile = async (file: File) => {
    try {
      setUploadError(null)
      const parsed = await parseUploadedFile(file)
      setDatasets((prev) => [parsed, ...prev])
      setActiveDatasetId(parsed.id)
      showToast(
        `Loaded "${parsed.name}" (${parsed.records.toLocaleString()} rows × ${parsed.columns.length} cols)`,
      )
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to parse uploaded file.'
      setUploadError(message)
      setActiveSection('datasets')
    }
  }

  const handleGlobalFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    await handleUploadFile(file)
    e.target.value = ''
  }

  const triggerGlobalUpload = () => {
    globalUploadRef.current?.click()
  }

  const handleLoadDemoDataset = () => {
    const existing = datasets.find((d) => d.origin === 'demo')
    if (existing) {
      setActiveDatasetId(existing.id)
      showToast(`Activated demo dataset "${existing.name}"`)
      return
    }
    const demo = createDemoDataset()
    setDatasets((prev) => [...prev, demo])
    setActiveDatasetId(demo.id)
    showToast(`Loaded sample demo dataset "${demo.name}"`)
  }

  const handleRemoveDataset = (id: string) => {
    setDatasets((prev) => {
      const next = prev.filter((d) => d.id !== id)
      if (activeDatasetId === id) {
        setActiveDatasetId(next[0]?.id ?? '')
      }
      return next
    })
    showToast('Dataset removed from workspace')
  }

  const handleApplyCleaningCopy = (
    sourceDataset: DatasetItem,
    cleanedColumns: DatasetColumn[],
    cleanedRows: DataRow[],
    summaryText: string,
  ) => {
    const quality = computeDatasetQualitySummary(cleanedRows, cleanedColumns)
    const cleanedItem: DatasetItem = {
      id: `ds-cleaned-${Date.now()}`,
      name: `${sourceDataset.name}_cleaned`,
      origin: 'uploaded',
      source: sourceDataset.source,
      records: cleanedRows.length,
      sizeLabel: sourceDataset.sizeLabel,
      lastUpdated: 'Just now',
      status: quality.missingCells === 0 && quality.duplicateRows === 0 ? 'Ready' : 'Needs Cleaning',
      owner: 'Cleaned Output',
      description: `Cleaned copy of ${sourceDataset.name}: ${summaryText}`,
      columns: cleanedColumns,
      rows: cleanedRows,
    }
    setDatasets((prev) => [cleanedItem, ...prev])
    setActiveDatasetId(cleanedItem.id)
    showToast(`Saved cleaned dataset "${cleanedItem.name}"`)
  }

  const handleExportProfileCsv = () => {
    if (!activeDataset) {
      showToast('Select or upload a dataset first')
      return
    }
    const profiles = activeDataset.columns.map((col) =>
      computeColumnProfile(activeDataset.rows, col),
    )
    const headers = [
      'Column',
      'Type',
      'NonNull',
      'Missing',
      'MissingPct',
      'Unique',
      'Mode',
      'Min',
      'Max',
      'Mean',
      'Median',
      'StdDev',
    ]
    const rows = profiles.map((p) => ({
      Column: p.name,
      Type: p.type,
      NonNull: p.nonNullCount,
      Missing: p.missingCount,
      MissingPct: p.missingPct,
      Unique: p.uniqueCount,
      Mode: p.mode,
      Min: p.min,
      Max: p.max,
      Mean: p.mean,
      Median: p.median,
      StdDev: p.stdDev,
    }))
    triggerFileDownload(
      `${activeDataset.name}_profile.csv`,
      exportRowsToCsv(headers, rows),
      'text/csv;charset=utf-8;',
    )
    showToast(`Exported ${activeDataset.name}_profile.csv`)
  }

  const handleExportDatasetCsv = (suffix: string) => {
    if (!activeDataset) {
      showToast('Select or upload a dataset first')
      return
    }
    const cols = activeDataset.columns.map((c) => c.name)
    triggerFileDownload(
      `${activeDataset.name}_${suffix}.csv`,
      exportRowsToCsv(cols, activeDataset.rows),
      'text/csv;charset=utf-8;',
    )
    showToast(`Exported ${activeDataset.name}_${suffix}.csv`)
  }

  const handlePrimaryAction = () => {
    if (activeSection === 'overview' || activeSection === 'datasets') {
      triggerGlobalUpload()
      return
    }
    if (activeSection === 'profiling') {
      handleExportProfileCsv()
      return
    }
    if (activeSection === 'cleaning') {
      handleExportDatasetCsv('cleaned')
      return
    }
    if (activeSection === 'analytics' || activeSection === 'reports') {
      handleExportDatasetCsv('summary')
      return
    }
    if (activeSection === 'visualizations') {
      const svgEl = document.querySelector('.chart-svg')
      if (svgEl) {
        const xml = new XMLSerializer().serializeToString(svgEl)
        const name = activeDataset?.name ?? 'insightx'
        triggerFileDownload(
          `${name}_chart.svg`,
          xml,
          'image/svg+xml;charset=utf-8;',
        )
        showToast(`Exported ${name}_chart.svg`)
      }
      return
    }
    if (activeSection === 'sql') {
      if (!sqlQueryText.trim()) {
        setSqlStatus('validation_error')
        setSqlStatusMessage('SQL editor is empty. Enter a SELECT query to run.')
        return
      }
      const response = checkSqlBackendAvailability()
      setSqlStatus('backend_required')
      setSqlStatusMessage(
        response.errorMessage ??
          'Python + FastAPI backend SQL engine is not connected.',
      )
    }
  }

  return (
    <div className="app-shell">
      <input
        ref={globalUploadRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        className="sr-only"
        onChange={handleGlobalFileInputChange}
        aria-label="Global dataset upload"
      />

      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        datasetCount={datasets.length}
        isDemoActive={activeDataset?.origin === 'demo'}
      />

      <div className="workspace">
        <HeaderBar
          activeSection={activeSection}
          activeDataset={activeDataset}
          datasets={datasets}
          onSelectDataset={setActiveDatasetId}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onPrimaryAction={handlePrimaryAction}
        />

        <main className="workspace__content">
          {activeSection === 'overview' && (
            <OverviewView
              datasets={datasets}
              activeDataset={activeDataset}
              onNavigate={setActiveSection}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
              onSelectDataset={setActiveDatasetId}
            />
          )}

          {activeSection === 'datasets' && (
            <DatasetExplorerView
              datasets={datasets}
              activeDataset={activeDataset}
              onSelectActiveDataset={setActiveDatasetId}
              onUploadFile={handleUploadFile}
              onLoadDemoDataset={handleLoadDemoDataset}
              onRemoveDataset={handleRemoveDataset}
              uploadError={uploadError}
              onClearUploadError={() => setUploadError(null)}
            />
          )}

          {activeSection === 'profiling' && (
            <DataProfilingView
              activeDataset={activeDataset}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
            />
          )}

          {activeSection === 'cleaning' && (
            <DataCleaningView
              activeDataset={activeDataset}
              onApplyCleaningCopy={handleApplyCleaningCopy}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsView
              activeDataset={activeDataset}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
            />
          )}

          {activeSection === 'visualizations' && (
            <VisualizationsView
              datasets={datasets}
              activeDataset={activeDataset}
              onSelectDataset={setActiveDatasetId}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
              onExportChartNotify={showToast}
            />
          )}

          {activeSection === 'sql' && (
            <SqlWorkspaceView
              activeDataset={activeDataset}
              queryText={sqlQueryText}
              onQueryTextChange={setSqlQueryText}
              status={sqlStatus}
              statusMessage={sqlStatusMessage}
              onStatusChange={(nextStatus, nextMessage) => {
                setSqlStatus(nextStatus)
                setSqlStatusMessage(nextMessage)
              }}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              activeDataset={activeDataset}
              onUploadClick={triggerGlobalUpload}
              onLoadDemoClick={handleLoadDemoDataset}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          <span className="status-dot status-dot--accent" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  )
}

export default App
