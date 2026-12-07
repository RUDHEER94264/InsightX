/**
 * Clean service boundary for future Python + FastAPI backend integration.
 * No network calls or backend execution are performed in this frontend phase.
 */

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000',
  endpoints: {
    datasetsUpload: '/api/v1/datasets/upload',
    datasetsProfile: '/api/v1/datasets/{id}/profile',
    datasetsClean: '/api/v1/datasets/{id}/clean',
    sqlExecute: '/api/v1/sql/execute',
    reportsExport: '/api/v1/reports/export',
  },
} as const

export interface SqlExecutionResponse {
  connected: boolean
  columns: string[]
  rows: Array<Record<string, string | number | boolean | null>>
  executionTimeMs: number | null
  errorMessage: string | null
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
