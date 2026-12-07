export type NavSection =
  | 'overview'
  | 'datasets'
  | 'profiling'
  | 'cleaning'
  | 'analytics'
  | 'visualizations'
  | 'sql'
  | 'reports'

export type DateRangeKey = '7D' | '30D' | '90D' | '12M'

export type SegmentFilter = 'All' | 'Enterprise' | 'Mid-Market' | 'SMB'

export interface KpiMetric {
  id: string
  label: string
  value: string
  delta: string
  positive: boolean
  subtitle: string
  sparkline: number[]
}

export interface TrendPoint {
  label: string
  actual: number
  target: number
  margin: number
  customers: number
}

export interface SegmentMetric {
  id: string
  name: string
  region: string
  revenue: number
  growthPct: number
  repeatRatePct: number
  grossMarginPct: number
  activeAccounts: number
}

export type DatasetStatus = 'Ready' | 'Needs Cleaning' | 'Syncing'

export type DatasetOrigin = 'demo' | 'uploaded'

export type CellValue = string | number | boolean | null

export type DataRow = Record<string, CellValue>

export interface DatasetColumn {
  name: string
  type: 'string' | 'number' | 'timestamp' | 'boolean'
  nullPct: number
}

export interface DatasetItem {
  id: string
  name: string
  origin: DatasetOrigin
  source: 'Demo CSV' | 'CSV Upload' | 'XLSX Upload' | 'PostgreSQL' | 'Warehouse Export'
  records: number
  sizeLabel: string
  lastUpdated: string
  status: DatasetStatus
  owner: string
  description: string
  columns: DatasetColumn[]
  rows: DataRow[]
  originalFilename?: string
  fileFormat?: 'csv' | 'xlsx'
  isLocalOnly?: boolean
}

export type ReportFormat = 'PDF' | 'CSV' | 'XLSX'
export type ReportStatus = 'Ready' | 'Scheduled'

export interface ExecutiveReport {
  id: string
  title: string
  category: string
  format: ReportFormat
  schedule: string
  generatedAt: string
  status: ReportStatus
  owner: string
  isDemo: boolean
  highlights: string[]
  metricsSnapshot: Array<{ label: string; value: string }>
}
