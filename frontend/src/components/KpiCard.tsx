import type { KpiMetric } from '../types/bi'

interface KpiCardProps {
  metric: KpiMetric
}

export function KpiCard({ metric }: KpiCardProps) {
  const max = Math.max(...metric.sparkline)
  const min = Math.min(...metric.sparkline)
  const span = max - min || 1
  const width = 96
  const height = 28

  const points = metric.sparkline
    .map((val, idx) => {
      const x = (idx / Math.max(metric.sparkline.length - 1, 1)) * width
      const y = height - ((val - min) / span) * (height - 6) - 3
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <article className="kpi-card">
      <div className="kpi-card__header">
        <span className="kpi-card__label">{metric.label}</span>
        <span
          className={`delta-pill tabular-nums ${
            metric.positive ? 'delta-pill--positive' : 'delta-pill--negative'
          }`}
        >
          {metric.delta}
        </span>
      </div>

      <div className="kpi-card__body">
        <strong className="kpi-card__value tabular-nums">{metric.value}</strong>
        <svg
          className="kpi-card__sparkline"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
        >
          <polyline
            fill="none"
            stroke={metric.positive ? '#10a37f' : '#d9a05b'}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points}
          />
        </svg>
      </div>

      <p className="kpi-card__subtitle">{metric.subtitle}</p>
    </article>
  )
}
