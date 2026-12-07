import { useState } from 'react'
import {
  computeColumnProfile,
  computeDatasetQualitySummary,
} from '../../services/analyticsEngine'
import {
  exportRowsToCsv,
  exportRowsToExcelXml,
  triggerFileDownload,
} from '../../services/datasetParser'
import type { DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'
import { DownloadIcon, ReportsIcon } from '../Icons'

interface ReportsViewProps {
  activeDataset: DatasetItem | null
  onUploadClick: () => void
  onLoadDemoClick: () => void
  onNotify: (msg: string) => void
}

type ReportKey = 'dataset-summary' | 'statistical-summary' | 'data-quality'

export function ReportsView({
  activeDataset,
  onUploadClick,
  onLoadDemoClick,
  onNotify,
}: ReportsViewProps) {
  const [selectedReport, setSelectedReport] =
    useState<ReportKey>('dataset-summary')

  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Loaded for Reporting"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to generate statistical summaries, data quality reports, and CSV/Excel/PDF exports."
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
  const profiles = activeDataset.columns.map((col) =>
    computeColumnProfile(activeDataset.rows, col),
  )

  const handleExportCsv = () => {
    const colNames = activeDataset.columns.map((c) => c.name)
    const csv = exportRowsToCsv(colNames, activeDataset.rows)
    triggerFileDownload(
      `${activeDataset.name}_dataset_export.csv`,
      csv,
      'text/csv;charset=utf-8;',
    )
    onNotify(`Exported ${activeDataset.name}_dataset_export.csv`)
  }

  const handleExportStatsCsv = () => {
    const headers = [
      'Column',
      'Type',
      'NonNull',
      'Missing',
      'MissingPct',
      'Unique',
      'Min',
      'Max',
      'Mean',
      'Median',
      'StdDev',
    ]
    const statRows = profiles.map((p) => ({
      Column: p.name,
      Type: p.type,
      NonNull: p.nonNullCount,
      Missing: p.missingCount,
      MissingPct: p.missingPct,
      Unique: p.uniqueCount,
      Min: p.min,
      Max: p.max,
      Mean: p.mean,
      Median: p.median,
      StdDev: p.stdDev,
    }))
    const csv = exportRowsToCsv(headers, statRows)
    triggerFileDownload(
      `${activeDataset.name}_statistical_summary.csv`,
      csv,
      'text/csv;charset=utf-8;',
    )
    onNotify(`Exported ${activeDataset.name}_statistical_summary.csv`)
  }

  const handleExportExcel = () => {
    const colNames = activeDataset.columns.map((c) => c.name)
    const xml = exportRowsToExcelXml(
      activeDataset.name,
      colNames,
      activeDataset.rows,
    )
    triggerFileDownload(
      `${activeDataset.name}_workbook.xls`,
      xml,
      'application/vnd.ms-excel;charset=utf-8;',
    )
    onNotify(`Exported ${activeDataset.name}_workbook.xls`)
  }

  const handlePrintPdf = () => {
    window.print()
    onNotify('Opened print / Save as PDF dialog')
  }

  const reportCards: Array<{
    key: ReportKey
    title: string
    subtitle: string
    highlights: string[]
  }> = [
    {
      key: 'dataset-summary',
      title: 'Dataset Summary Report',
      subtitle: `${activeDataset.name} · ${quality.totalRows} rows × ${quality.totalColumns} columns`,
      highlights: [
        `Origin: ${activeDataset.origin === 'demo' ? 'DEMO DATA (Sample)' : 'User Uploaded Dataset'} (${activeDataset.source}).`,
        `Estimated footprint: ${activeDataset.sizeLabel} across ${quality.totalColumns} typed columns.`,
        `Numeric columns: ${activeDataset.columns.filter((c) => c.type === 'number').length}; Categorical/Date columns: ${activeDataset.columns.filter((c) => c.type !== 'number').length}.`,
      ],
    },
    {
      key: 'statistical-summary',
      title: 'Statistical Summary Report',
      subtitle: 'Descriptive min, max, mean, median, and standard deviation per column',
      highlights: profiles
        .filter((p) => p.type === 'number')
        .slice(0, 4)
        .map(
          (p) =>
            `${p.name}: mean ${p.mean}, median ${p.median}, range ${p.min}–${p.max}, std dev ${p.stdDev}.`,
        ),
    },
    {
      key: 'data-quality',
      title: 'Data Quality Audit Report',
      subtitle: 'Completeness, duplicate detection, and cleaning readiness',
      highlights: [
        `Overall Data Quality Score: ${quality.qualityScore}%.`,
        `Missing cells detected: ${quality.missingCells} (${quality.missingPct}% of all cells).`,
        `Duplicate rows detected: ${quality.duplicateRows}.`,
      ],
    },
  ]

  const activeReport =
    reportCards.find((r) => r.key === selectedReport) ?? reportCards[0]

  return (
    <div className="workspace-stack">
      {activeDataset.origin === 'demo' && (
        <div className="demo-notice-bar">
          <DemoBadge />
          <span>
            Report summaries and exports reflect sample dataset{' '}
            <code>{activeDataset.name}</code>.
          </span>
        </div>
      )}

      <div className="reports-layout">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Analytical &amp; Quality Reports</h2>
              <p className="panel__subtitle">
                Generated directly from {activeDataset.name}
              </p>
            </div>
          </div>

          <div className="compact-list">
            {reportCards.map((report) => {
              const isSelected = selectedReport === report.key
              return (
                <div
                  key={report.key}
                  className={`report-row ${
                    isSelected ? 'report-row--selected' : ''
                  }`}
                  onClick={() => setSelectedReport(report.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedReport(report.key)
                    }
                  }}
                >
                  <div className="report-row__main">
                    <span className="report-row__icon">
                      <ReportsIcon size={16} />
                    </span>
                    <div>
                      <div className="report-row__title">{report.title}</div>
                      <div className="report-row__meta">{report.subtitle}</div>
                    </div>
                  </div>

                  <div
                    className="report-row__right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={
                        report.key === 'statistical-summary'
                          ? handleExportStatsCsv
                          : handleExportCsv
                      }
                    >
                      <DownloadIcon size={14} />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleExportExcel}
                    >
                      <span>Excel</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <aside className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Report Preview &amp; Exports</h2>
              <p className="panel__subtitle">{activeDataset.name}</p>
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={handlePrintPdf}
            >
              <DownloadIcon size={14} />
              <span>Print / PDF</span>
            </button>
          </div>

          <div className="report-preview">
            <h3 className="report-preview__title">{activeReport.title}</h3>
            <p className="report-preview__meta">{activeReport.subtitle}</p>

            <div className="report-preview__metrics">
              <div className="schema-meta-box">
                <span>Rows</span>
                <strong className="tabular-nums">
                  {quality.totalRows.toLocaleString()}
                </strong>
              </div>
              <div className="schema-meta-box">
                <span>Missing Cells</span>
                <strong className="tabular-nums">{quality.missingCells}</strong>
              </div>
              <div className="schema-meta-box">
                <span>Quality Score</span>
                <strong className="tabular-nums">{quality.qualityScore}%</strong>
              </div>
            </div>

            <div className="report-preview__section">
              <span className="insight-card__rec-label">Computed Findings</span>
              <ul className="report-preview__list">
                {activeReport.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>

            <div className="panel__actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportCsv}
              >
                Export Dataset CSV
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportStatsCsv}
              >
                Export Stats CSV
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportExcel}
              >
                Export Excel (.xls)
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
