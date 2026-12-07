import { useState } from 'react'
import type { TrendPoint } from '../../types/bi'

interface RevenueTrendChartProps {
  data: TrendPoint[]
  title?: string
  subtitle?: string
}

type ChartMetric = 'revenue' | 'margin' | 'customers'

function formatCompactMoney(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`
  return `$${val}`
}

export function RevenueTrendChart({
  data,
  title = 'Revenue Trajectory vs. Plan',
  subtitle = 'Recognized revenue compared against quarterly operating target',
}: RevenueTrendChartProps) {
  const [metric, setMetric] = useState<ChartMetric>('revenue')
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [showTarget, setShowTarget] = useState(true)

  const width = 680
  const height = 270
  const padLeft = 56
  const padRight = 20
  const padTop = 20
  const padBottom = 36
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const primaryValues = data.map((d) =>
    metric === 'revenue'
      ? d.actual
      : metric === 'margin'
        ? d.margin
        : d.customers,
  )
  const targetValues =
    metric === 'revenue' && showTarget ? data.map((d) => d.target) : []

  const allValues = [...primaryValues, ...targetValues]
  const rawMax = Math.max(...allValues, 1)
  const rawMin =
    metric === 'margin' ? Math.max(0, Math.min(...allValues) - 4) : 0
  const maxVal = metric === 'margin' ? Math.min(100, rawMax + 2) : rawMax * 1.1
  const span = maxVal - rawMin || 1

  const getX = (index: number) => {
    if (data.length <= 1) return padLeft + plotW / 2
    return padLeft + (index / (data.length - 1)) * plotW
  }

  const getY = (val: number) =>
    padTop + plotH - ((val - rawMin) / span) * plotH

  const primaryPath = primaryValues
    .map((val, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx)} ${getY(val)}`)
    .join(' ')

  const areaPath =
    data.length > 0
      ? `${primaryPath} L ${getX(data.length - 1)} ${padTop + plotH} L ${getX(
          0,
        )} ${padTop + plotH} Z`
      : ''

  const targetPath =
    targetValues.length > 0
      ? targetValues
          .map(
            (val, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx)} ${getY(val)}`,
          )
          .join(' ')
      : ''

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => rawMin + span * t)

  const formatTick = (val: number) => {
    if (metric === 'revenue') return formatCompactMoney(val)
    if (metric === 'margin') return `${val.toFixed(0)}%`
    return Math.round(val).toLocaleString()
  }

  const activeIndex = hoveredIdx ?? data.length - 1
  const activePoint = data[activeIndex]
  const activePrimary = primaryValues[activeIndex] ?? 0
  const activeX = getX(activeIndex)
  const activeY = getY(activePrimary)

  return (
    <section className="panel">
      <div className="panel__header">
        <div>
          <h2 className="panel__title">{title}</h2>
          <p className="panel__subtitle">{subtitle}</p>
        </div>

        <div className="panel__actions">
          {metric === 'revenue' && (
            <button
              type="button"
              className={`chip-toggle ${showTarget ? 'chip-toggle--active' : ''}`}
              onClick={() => setShowTarget((prev) => !prev)}
            >
              <span className="chip-toggle__line" />
              Plan Target
            </button>
          )}

          <div className="segmented-control" role="group" aria-label="Chart Metric">
            <button
              type="button"
              className={`segmented-control__btn ${
                metric === 'revenue' ? 'segmented-control__btn--active' : ''
              }`}
              onClick={() => setMetric('revenue')}
            >
              Revenue
            </button>
            <button
              type="button"
              className={`segmented-control__btn ${
                metric === 'margin' ? 'segmented-control__btn--active' : ''
              }`}
              onClick={() => setMetric('margin')}
            >
              Margin %
            </button>
            <button
              type="button"
              className={`segmented-control__btn ${
                metric === 'customers' ? 'segmented-control__btn--active' : ''
              }`}
              onClick={() => setMetric('customers')}
            >
              Accounts
            </button>
          </div>
        </div>
      </div>

      {activePoint && (
        <div className="chart-readout">
          <div className="chart-readout__item">
            <span className="chart-readout__label">Period</span>
            <strong className="chart-readout__val">{activePoint.label}</strong>
          </div>
          <div className="chart-readout__item">
            <span className="chart-readout__label">
              {metric === 'revenue'
                ? 'Actual Revenue'
                : metric === 'margin'
                  ? 'Gross Margin'
                  : 'Active Accounts'}
            </span>
            <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
              {metric === 'revenue'
                ? `$${activePoint.actual.toLocaleString()}`
                : metric === 'margin'
                  ? `${activePoint.margin.toFixed(1)}%`
                  : activePoint.customers.toLocaleString()}
            </strong>
          </div>
          {metric === 'revenue' && showTarget && (
            <div className="chart-readout__item">
              <span className="chart-readout__label">Operating Plan</span>
              <strong className="chart-readout__val tabular-nums">
                ${activePoint.target.toLocaleString()}
              </strong>
            </div>
          )}
          <div className="chart-readout__item">
            <span className="chart-readout__label">Variance</span>
            <strong className="chart-readout__val tabular-nums">
              {activePoint.actual >= activePoint.target ? '+' : ''}
              {(
                ((activePoint.actual - activePoint.target) /
                  Math.max(activePoint.target, 1)) *
                100
              ).toFixed(1)}
              %
            </strong>
          </div>
        </div>
      )}

      <div className="chart-wrapper">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {yTicks.map((tickVal, idx) => {
            const y = getY(tickVal)
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#333333"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="#A1A1AA"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {formatTick(tickVal)}
                </text>
              </g>
            )
          })}

          {areaPath && (
            <path d={areaPath} fill="rgba(16, 163, 127, 0.1)" />
          )}

          {targetPath && (
            <path
              d={targetPath}
              fill="none"
              stroke="#71717A"
              strokeWidth={1.6}
              strokeDasharray="4 4"
            />
          )}

          <path
            d={primaryPath}
            fill="none"
            stroke="#10A37F"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Crosshair */}
          <line
            x1={activeX}
            y1={padTop}
            x2={activeX}
            y2={padTop + plotH}
            stroke="#4A4A4A"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Active Point */}
          <circle
            cx={activeX}
            cy={activeY}
            r={4.5}
            fill="#10A37F"
            stroke="#2A2A2A"
            strokeWidth={2}
          />

          {/* X Axis Labels + Interactive Hit Zones */}
          {data.map((point, idx) => {
            const x = getX(idx)
            const sliceW = plotW / Math.max(data.length, 1)
            return (
              <g key={point.label}>
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={activeIndex === idx ? '#FFFFFF' : '#A1A1AA'}
                  fontSize={11}
                  fontWeight={activeIndex === idx ? 600 : 400}
                >
                  {point.label}
                </text>
                <rect
                  x={Math.max(padLeft, x - sliceW / 2)}
                  y={padTop}
                  width={sliceW}
                  height={plotH + 24}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  style={{ cursor: 'crosshair' }}
                />
              </g>
            )
          })}
        </svg>
      </div>
    </section>
  )
}
