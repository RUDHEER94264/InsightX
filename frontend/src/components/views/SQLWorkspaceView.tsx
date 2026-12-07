import { checkSqlBackendAvailability } from '../../services/apiClient'
import type { DatasetItem } from '../../types/bi'
import { DemoBadge } from '../common/DemoBadge'
import { EmptyState } from '../common/EmptyState'
import { PlayIcon } from '../Icons'

export type SqlStatusKind = 'idle' | 'validation_error' | 'backend_required'

interface SqlWorkspaceViewProps {
  activeDataset: DatasetItem | null
  queryText: string
  onQueryTextChange: (next: string) => void
  status: SqlStatusKind
  statusMessage: string
  onStatusChange: (status: SqlStatusKind, message: string) => void
  onUploadClick: () => void
  onLoadDemoClick: () => void
}

export function SqlWorkspaceView({
  activeDataset,
  queryText,
  onQueryTextChange,
  status,
  statusMessage,
  onStatusChange,
  onUploadClick,
  onLoadDemoClick,
}: SqlWorkspaceViewProps) {
  const executeSqlCheck = () => {
    const trimmed = queryText.trim()
    if (!trimmed) {
      onStatusChange(
        'validation_error',
        'SQL editor is empty. Enter a SELECT query to run.',
      )
      return
    }
    const response = checkSqlBackendAvailability()
    onStatusChange(
      'backend_required',
      response.errorMessage ??
        'Python + FastAPI backend SQL engine is not connected.',
    )
  }

  if (!activeDataset) {
    return (
      <div className="workspace-stack">
        <EmptyState
          title="No Dataset Available for SQL Workspace"
          description="Upload a CSV or Excel dataset, or load the labelled demo dataset to inspect table schemas and draft SQL queries."
          onUploadClick={onUploadClick}
          onLoadDemoClick={onLoadDemoClick}
        />
      </div>
    )
  }

  const groupCandidate =
    activeDataset.columns.find((c) => c.type === 'string')?.name ??
    activeDataset.columns[0]?.name ??
    'col'
  const numCandidate =
    activeDataset.columns.find((c) => c.type === 'number')?.name ??
    activeDataset.columns[0]?.name ??
    'col'

  const insertColumnToken = (colName: string) => {
    onQueryTextChange(queryText ? `${queryText} ${colName}` : colName)
  }

  return (
    <div className="workspace-stack">
      <div className="demo-notice-bar">
        {activeDataset.origin === 'demo' && <DemoBadge />}
        <span>
          Frontend SQL editor ready for <code>{activeDataset.name}</code>.
          Secure query execution will run through the Python + FastAPI backend
          once connected.
        </span>
      </div>

      <div className="datasets-layout">
        <section className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">SQL Editor</h2>
              <p className="panel__subtitle">
                Draft analytical queries against <code>{activeDataset.name}</code>
              </p>
            </div>

            <div className="panel__actions">
              <button
                type="button"
                className="btn-ghost"
                onClick={() =>
                  onQueryTextChange(
                    `SELECT ${groupCandidate}, COUNT(*) AS row_count, SUM(${numCandidate}) AS total_value\nFROM ${activeDataset.name}\nGROUP BY ${groupCandidate}\nORDER BY total_value DESC;`,
                  )
                }
              >
                Group-By Template
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onQueryTextChange('')
                  onStatusChange('idle', '')
                }}
              >
                Clear Query
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={executeSqlCheck}
              >
                <PlayIcon size={14} />
                <span>Execute Query</span>
              </button>
            </div>
          </div>

          <textarea
            className="sql-editor"
            rows={8}
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            placeholder={`SELECT * FROM ${activeDataset.name} LIMIT 25;`}
            spellCheck={false}
            aria-label="SQL Query Editor"
          />

          <div className="sql-status-bar">
            <div className="sql-status-bar__left">
              <span
                className={`status-dot ${
                  status === 'idle' ? 'status-dot--accent' : 'status-dot--warning'
                }`}
              />
              <span>
                Status:{' '}
                {status === 'idle'
                  ? 'Ready (Awaiting FastAPI SQL Backend)'
                  : status === 'validation_error'
                    ? 'Validation Error'
                    : 'Backend Execution Required'}
              </span>
            </div>
            <span className="tag-pill">Endpoint: POST /api/v1/sql/execute</span>
          </div>

          {status !== 'idle' && statusMessage && (
            <div className="error-banner" role="alert">
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="empty-inline">
            <strong>Query Results Table (Empty)</strong>
            <p>
              No simulated rows are displayed. Connect the FastAPI SQL execution
              service to execute queries and stream verified result sets here.
            </p>
          </div>
        </section>

        <aside className="panel">
          <div className="panel__header">
            <div>
              <h2 className="panel__title">Active Table Schema</h2>
              <p className="panel__subtitle">
                Click a column name to append it to the SQL editor
              </p>
            </div>
          </div>

          <div className="schema-meta-grid">
            <div className="schema-meta-box">
              <span>Table</span>
              <strong className="schema-col-name">{activeDataset.name}</strong>
            </div>
            <div className="schema-meta-box">
              <span>Columns</span>
              <strong className="tabular-nums">
                {activeDataset.columns.length}
              </strong>
            </div>
          </div>

          <div className="schema-list">
            {activeDataset.columns.map((col) => (
              <button
                key={col.name}
                type="button"
                className="schema-row schema-row--clickable"
                onClick={() => insertColumnToken(col.name)}
              >
                <code className="schema-col-name">{col.name}</code>
                <span className="tag-pill">{col.type}</span>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
