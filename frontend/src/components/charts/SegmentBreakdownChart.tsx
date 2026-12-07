import { useState } from 'react'
import type { SegmentMetric } from '../../types/bi'

interface SegmentBreakdownChartProps {
  segments: SegmentMetric[]
  selectedSegmentId?: string | null
  onSelectSegment?: (segment: SegmentMetric) => void
  title?: string
  subtitle?: string
}

function formatCompactValue(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return value.toLocaleString()
}

export function SegmentBreakdownChart({
  segments,
  selectedSegmentId,
  onSelectSegment,
  title = 'Group Breakdown',
  subtitle,
}: SegmentBreakdownChartProps) {
  const [sortBy, setSortBy] = useState<'revenue' | 'growth'>('revenue')

  const sorted = [...segments].sort((a, b) =>
    sortBy === 'revenue' ? b.revenue - a.revenue : b.growthPct - a.growthPct,
  )

  const maxVal = Math.max(...segments.map((s) => s.revenue), 1)
  const totalVal = segments.reduce((sum, s) => sum + s.revenue, 0)

  return (
    <section className="panel">
      <div className="panel__header">
        <div>
          <h2 className="panel__title">{title}</h2>
          <p className="panel__subtitle">
            {subtitle ?? `Total across groups: ${formatCompactValue(totalVal)}`}
          </p>
        </div>

        <div className="segmented-control" role="group" aria-label="Sort Groups">
          <button
            type="button"
            className={`segmented-control__btn ${
              sortBy === 'revenue' ? 'segmented-control__btn--active' : ''
            }`}
            onClick={() => setSortBy('revenue')}
          >
            Total
          </button>
          <button
            type="button"
            className={`segmented-control__btn ${
              sortBy === 'growth' ? 'segmented-control__btn--active' : ''
            }`}
            onClick={() => setSortBy('growth')}
          >
            Share %
          </button>
        </div>
      </div>

      <div className="segment-bars">
        {sorted.map((seg) => {
          const widthPct = (seg.revenue / maxVal) * 100
          const sharePct = totalVal > 0 ? (seg.revenue / totalVal) * 100 : 0
          const isSelected = selectedSegmentId === seg.id

          return (
            <button
              key={seg.id}
              type="button"
              className={`segment-bar-row ${
                isSelected ? 'segment-bar-row--selected' : ''
              }`}
              onClick={() => onSelectSegment?.(seg)}
            >
              <div className="segment-bar-row__top">
                <div className="segment-bar-row__title">
                  <span className="segment-bar-row__name">{seg.name}</span>
                  <span className="segment-bar-row__region">{seg.region}</span>
                </div>
                <div className="segment-bar-row__stats tabular-nums">
                  <span className="segment-bar-row__arr">
                    {formatCompactValue(seg.revenue)}
                  </span>
                  <span className="segment-bar-row__share">
                    ({sharePct.toFixed(1)}%)
                  </span>
                  <span className="delta-pill delta-pill--positive">
                    {seg.activeAccounts} rows
                  </span>
                </div>
              </div>

              <div className="segment-bar-row__track">
                <div
                  className="segment-bar-row__fill"
                  style={{ width: `${widthPct.toFixed(1)}%` }}
                />
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
