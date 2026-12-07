/**
 * Service client for the InsightX Python + FastAPI backend.
 */
import type { DataRow, DatasetColumn, DatasetItem } from '../types/bi'

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000',
  endpoints: {
    datasetsUpload: '/api/v1/datasets/upload',
    datasetsList: '/api/v1/datasets',
    datasetsDetail: '/api/v1/datasets/{id}',
    datasetsPreview: '/api/v1/datasets/{id}/preview',
    datasetsDelete: '/api/v1/datasets/{id}',
    datasetsProfile: '/api/v1/datasets/{id}/profile',
    datasetsClean: '/api/v1/datasets/{id}/clean',
    sqlExecute: '/api/v1/sql/execute',
    reportsExport: '/api/v1/reports/export',
  },
} as const

export interface BackendDatasetColumn {
  name: string
  type: DatasetColumn['type']
  null_pct: number
}

export interface BackendDatasetMetadata {
  id: string
  original_filename: string
  stored_filename: string
  file_format: 'csv' | 'xlsx'
  file_size: number
  uploaded_at: string
  row_count: number
  column_count: number
  column_names: string[]
  column_schema: BackendDatasetColumn[]
}

export interface BackendDatasetListResponse {
  items: BackendDatasetMetadata[]
  total: number
}

export interface BackendDatasetPreviewResponse {
  dataset_id: string
  original_filename: string
  file_format: 'csv' | 'xlsx'
  columns: string[]
  column_schema: BackendDatasetColumn[]
  rows: DataRow[]
  total_rows: number
  limit: number
  offset: number
}

export interface BackendDatasetDeleteResponse {
  deleted: boolean
  dataset_id: string
  message: string
}

export type BackendDetectedColumnType =
  | 'numeric'
  | 'categorical'
  | 'date'
  | 'boolean'

export interface BackendDatasetOverviewProfile {
  total_rows: number
  total_columns: number
  total_cells: number
  total_missing_cells: number
  overall_missing_percentage: number
  duplicate_row_count: number
  duplicate_percentage: number
  duplicate_definition: string
  memory_usage_bytes: number
  memory_usage_label: string
  numeric_columns: string[]
  categorical_columns: string[]
  date_columns: string[]
  boolean_columns: string[]
}

export interface BackendNumericColumnStats {
  minimum: number | null
  maximum: number | null
  mean: number | null
  median: number | null
  mode: number | null
  mode_count: number
  range: number | null
  variance: number | null
  standard_deviation: number | null
  variance_type: 'sample'
  q1: number | null
  q2: number | null
  q3: number | null
  interquartile_range: number | null
}

export interface BackendCategoryFrequencyItem {
  value: string
  count: number
  percentage: number
}

export interface BackendCategoricalColumnStats {
  unique_categories: number
  most_frequent_value: string | null
  most_frequent_count: number
  top_values: BackendCategoryFrequencyItem[]
  frequency_distribution: BackendCategoryFrequencyItem[]
}

export interface BackendDateColumnStats {
  earliest_date: string | null
  latest_date: string | null
  date_range_days: number | null
  date_range_label: string | null
  valid_date_count: number
  invalid_date_count: number
  missing_date_count: number
}

export interface BackendBooleanColumnStats {
  true_count: number
  false_count: number
  true_percentage: number
  false_percentage: number
}

export interface BackendHistogramBin {
  label: string
  bin_min: number
  bin_max: number
  count: number
  percentage: number
}

export interface BackendHistogramData {
  bin_count: number
  minimum: number | null
  maximum: number | null
  bins: BackendHistogramBin[]
}

export interface BackendColumnProfileResponse {
  dataset_id: string
  column_name: string
  detected_type: BackendDetectedColumnType
  total_values: number
  non_null_count: number
  missing_count: number
  missing_percentage: number
  unique_value_count: number
  unique_percentage: number
  numeric_stats: BackendNumericColumnStats | null
  categorical_stats: BackendCategoricalColumnStats | null
  date_stats: BackendDateColumnStats | null
  boolean_stats: BackendBooleanColumnStats | null
  histogram: BackendHistogramData | null
}

export interface BackendDatasetProfileResponse {
  dataset_id: string
  original_filename: string
  file_format: 'csv' | 'xlsx'
  overview: BackendDatasetOverviewProfile
  columns: BackendColumnProfileResponse[]
}

export interface SqlExecutionResponse {
  connected: boolean
  columns: string[]
  rows: Array<Record<string, string | number | boolean | null>>
  executionTimeMs: number | null
  errorMessage: string | null
}

function buildUrl(path: string): string {
  const base = API_CONFIG.baseUrl.replace(/\/+$/, '')
  return `${base}${path}`
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function formatTimestampLabel(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp)
  if (Number.isNaN(parsed.getTime())) return 'Uploaded'
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const payload = await response.json()
    if (payload?.error?.message) return String(payload.error.message)
    if (payload?.detail) return String(payload.detail)
  } catch {
    // Fall back to HTTP status text when response is not JSON
  }
  return `Request failed with status ${response.status}`
}

export function mapBackendDatasetToItem(
  meta: BackendDatasetMetadata,
  rows: DataRow[] = [],
): DatasetItem {
  const schema =
    meta.column_schema && meta.column_schema.length > 0
      ? meta.column_schema
      : meta.column_names.map((name) => ({
          name,
          type: 'string' as const,
          null_pct: 0,
        }))

  const columns: DatasetColumn[] = schema.map((col) => ({
    name: col.name,
    type: col.type,
    nullPct: col.null_pct,
  }))

  const hasMissingValues = columns.some((col) => col.nullPct > 0)

  return {
    id: meta.id,
    name: meta.original_filename.replace(/\.(csv|xlsx)$/i, ''),
    originalFilename: meta.original_filename,
    fileFormat: meta.file_format,
    origin: 'uploaded',
    source: meta.file_format === 'xlsx' ? 'XLSX Upload' : 'CSV Upload',
    records: meta.row_count,
    sizeLabel: formatFileSize(meta.file_size),
    lastUpdated: formatTimestampLabel(meta.uploaded_at),
    status: hasMissingValues ? 'Needs Cleaning' : 'Ready',
    owner: 'Backend Storage',
    description: `Uploaded ${meta.file_format.toUpperCase()} dataset (${meta.row_count.toLocaleString()} rows × ${meta.column_count} columns).`,
    columns,
    rows,
  }
}

export function uploadDatasetToBackend(
  file: File,
  onProgress?: (progressPct: number) => void,
): Promise<BackendDatasetMetadata> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', buildUrl(API_CONFIG.endpoints.datasetsUpload))

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText || '{}')
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100)
          resolve(payload as BackendDatasetMetadata)
          return
        }
        const message =
          payload?.error?.message ??
          payload?.detail ??
          `Upload failed with status ${xhr.status}`
        reject(new Error(String(message)))
      } catch {
        reject(new Error(`Upload failed with status ${xhr.status}`))
      }
    }

    xhr.onerror = () => {
      reject(
        new Error(
          `Cannot reach InsightX backend at ${API_CONFIG.baseUrl}. Ensure FastAPI is running.`,
        ),
      )
    }

    const formData = new FormData()
    formData.append('file', file)
    xhr.send(formData)
  })
}

export async function fetchDatasetsFromBackend(
  search?: string,
): Promise<BackendDatasetListResponse> {
  const url = new URL(buildUrl(API_CONFIG.endpoints.datasetsList))
  const trimmed = (search ?? '').trim()
  if (trimmed) {
    url.searchParams.set('search', trimmed)
  }

  const response = await fetch(url.toString())
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendDatasetListResponse
}

export async function fetchDatasetDetailsFromBackend(
  datasetId: string,
): Promise<BackendDatasetMetadata> {
  const path = API_CONFIG.endpoints.datasetsDetail.replace(
    '{id}',
    encodeURIComponent(datasetId),
  )
  const response = await fetch(buildUrl(path))
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendDatasetMetadata
}

export async function fetchDatasetPreviewFromBackend(
  datasetId: string,
  limit: number,
  offset: number,
): Promise<BackendDatasetPreviewResponse> {
  const path = API_CONFIG.endpoints.datasetsPreview.replace(
    '{id}',
    encodeURIComponent(datasetId),
  )
  const url = new URL(buildUrl(path))
  url.searchParams.set('limit', String(limit))
  url.searchParams.set('offset', String(offset))

  const response = await fetch(url.toString())
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendDatasetPreviewResponse
}

export async function deleteDatasetFromBackend(
  datasetId: string,
): Promise<BackendDatasetDeleteResponse> {
  const path = API_CONFIG.endpoints.datasetsDelete.replace(
    '{id}',
    encodeURIComponent(datasetId),
  )
  const response = await fetch(buildUrl(path), { method: 'DELETE' })
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendDatasetDeleteResponse
}

export async function fetchDatasetProfileFromBackend(
  datasetId: string,
  bins = 10,
  topK = 10,
): Promise<BackendDatasetProfileResponse> {
  const path = API_CONFIG.endpoints.datasetsProfile.replace(
    '{id}',
    encodeURIComponent(datasetId),
  )
  const url = new URL(buildUrl(path))
  url.searchParams.set('bins', String(bins))
  url.searchParams.set('top_k', String(topK))

  const response = await fetch(url.toString())
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendDatasetProfileResponse
}

export async function fetchColumnProfileFromBackend(
  datasetId: string,
  columnName: string,
  bins = 10,
  topK = 10,
): Promise<BackendColumnProfileResponse> {
  const basePath = API_CONFIG.endpoints.datasetsProfile.replace(
    '{id}',
    encodeURIComponent(datasetId),
  )
  const url = new URL(buildUrl(`${basePath}/${encodeURIComponent(columnName)}`))
  url.searchParams.set('bins', String(bins))
  url.searchParams.set('top_k', String(topK))

  const response = await fetch(url.toString())
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }
  return (await response.json()) as BackendColumnProfileResponse
}

export function checkSqlBackendAvailability(): SqlExecutionResponse {
  return {
    connected: false,
    columns: [],
    rows: [],
    executionTimeMs: null,
    errorMessage:
      `SQL execution requires the Python + FastAPI backend engine (${API_CONFIG.endpoints.sqlExecute}). Frontend query execution is disabled until backend integration.`,
  }
}
