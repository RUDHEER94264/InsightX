import { DatasetsIcon, UploadIcon } from '../Icons'

interface EmptyStateProps {
  title: string
  description: string
  onUploadClick?: () => void
  onLoadDemoClick?: () => void
  showDemoAction?: boolean
}

export function EmptyState({
  title,
  description,
  onUploadClick,
  onLoadDemoClick,
  showDemoAction = true,
}: EmptyStateProps) {
  return (
    <section className="panel empty-state-panel" aria-label={title}>
      <div className="empty-state-panel__icon" aria-hidden="true">
        <DatasetsIcon size={22} />
      </div>
      <h2 className="panel__title">{title}</h2>
      <p className="empty-state-panel__desc">{description}</p>
      {(onUploadClick || (showDemoAction && onLoadDemoClick)) && (
        <div className="empty-state-panel__actions">
          {onUploadClick && (
            <button type="button" className="btn-primary" onClick={onUploadClick}>
              <UploadIcon size={15} />
              <span>Upload CSV / Excel</span>
            </button>
          )}
          {showDemoAction && onLoadDemoClick && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onLoadDemoClick}
            >
              <span>Load Demo Dataset</span>
            </button>
          )}
        </div>
      )}
    </section>
  )
}
