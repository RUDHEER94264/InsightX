import { useState, type RefObject } from 'react'
import { computeColumnProfile, computeGroupBy } from '../../services/analyticsEngine'
import type { DataRow, DatasetColumn } from '../../types/bi'

export type ChartKind =
  | 'bar'
  | 'line'
  | 'pie'
  | 'scatter'
  | 'histogram'
  | 'boxplot'
  | 'heatmap'

interface DynamicChartRendererProps {
  rows: DataRow[]
  columns: DatasetColumn[]
  chartType: ChartKind
  xColumn: string
  yColumn: string
  groupColumn: string
  aggregation: 'sum' | 'avg' | 'count'
  svgRef?: RefObject<SVGSVGElement | null>
}

const RESTRAINED_PALETTE = [
  '#10A37F',
  '#2DD4BF',
  '#52525B',
  '#0D9488',
  '#71717A',
  '#0F766E',
  '#A1A1AA',
]

function formatShortNumber(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export function DynamicChartRenderer({
  rows,
  columns,
  chartType,
  xColumn,
  yColumn,
  groupColumn,
  aggregation,
  svgRef,
}: DynamicChartRendererProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [hoverInfo, setHoverInfo] = useState<string | null>(null)

  const width = 760
  const height = 310
  const padLeft = 60
  const padRight = 24
  const padTop = 24
  const padBottom = 46
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  if (rows.length === 0) {
    return (
      <div className="empty-inline">
        No records match the active filter criteria.
      </div>
    )
  }

  // 1. BAR & LINE (Aggregated by X column)
  if (chartType === 'bar' || chartType === 'line') {
    const grouped = computeGroupBy(rows, xColumn, yColumn).slice(0, 12)
    const values = grouped.map((g) =>
      aggregation === 'sum' ? g.sum : aggregation === 'avg' ? g.avg : g.count,
    )
    const maxVal = Math.max(...values, 1) * 1.12
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t)

    const active = hoverIdx !== null ? grouped[hoverIdx] : grouped[0]
    const activeVal = hoverIdx !== null ? values[hoverIdx] : values[0]

    return (
      <div className="chart-stack">
        {active && (
          <div className="chart-readout">
            <div className="chart-readout__item">
              <span className="chart-readout__label">{xColumn}</span>
              <strong className="chart-readout__val">{active.group}</strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">
                {aggregation.toUpperCase()}({yColumn})
              </span>
              <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
                {activeVal.toLocaleString()}
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Records</span>
              <strong className="chart-readout__val tabular-nums">
                {active.count}
              </strong>
            </div>
          </div>
        )}

        <div className="chart-wrapper">
          <svg
            ref={svgRef}
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${chartType} chart of ${yColumn} by ${xColumn}`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {yTicks.map((tick, idx) => {
              const y = padTop + plotH - (tick / maxVal) * plotH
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
                    {formatShortNumber(tick)}
                  </text>
                </g>
              )
            })}

            {chartType === 'bar' &&
              grouped.map((item, idx) => {
                const slotW = plotW / Math.max(grouped.length, 1)
                const barW = Math.min(44, slotW * 0.58)
                const val = values[idx]
                const barH = (val / maxVal) * plotH
                const x = padLeft + idx * slotW + (slotW - barW) / 2
                const y = padTop + plotH - barH

                return (
                  <g
                    key={item.group}
                    onMouseEnter={() => setHoverIdx(idx)}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={Math.max(barH, 2)}
                      rx={4}
                      fill={hoverIdx === idx ? '#14B88F' : '#10A37F'}
                    />
                    <text
                      x={x + barW / 2}
                      y={height - 14}
                      textAnchor="middle"
                      fill={hoverIdx === idx ? '#FFFFFF' : '#A1A1AA'}
                      fontSize={11}
                    >
                      {item.group.length > 11
                        ? `${item.group.slice(0, 10)}…`
                        : item.group}
                    </text>
                  </g>
                )
              })}

            {chartType === 'line' && grouped.length > 0 && (() => {
              const getX = (idx: number) =>
                grouped.length <= 1
                  ? padLeft + plotW / 2
                  : padLeft + (idx / (grouped.length - 1)) * plotW
              const getY = (val: number) =>
                padTop + plotH - (val / maxVal) * plotH
              const path = values
                .map((v, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(v)}`)
                .join(' ')
              const area = `${path} L ${getX(grouped.length - 1)} ${padTop + plotH} L ${getX(0)} ${padTop + plotH} Z`

              return (
                <>
                  <path d={area} fill="rgba(16, 163, 127, 0.1)" />
                  <path
                    d={path}
                    fill="none"
                    stroke="#10A37F"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {grouped.map((item, idx) => {
                    const cx = getX(idx)
                    const cy = getY(values[idx])
                    return (
                      <g
                        key={item.group}
                        onMouseEnter={() => setHoverIdx(idx)}
                        style={{ cursor: 'crosshair' }}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={hoverIdx === idx ? 5.5 : 3.5}
                          fill="#10A37F"
                          stroke="#2A2A2A"
                          strokeWidth={1.8}
                        />
                        <text
                          x={cx}
                          y={height - 14}
                          textAnchor="middle"
                          fill={hoverIdx === idx ? '#FFFFFF' : '#A1A1AA'}
                          fontSize={10.5}
                        >
                          {item.group.length > 10
                            ? `${item.group.slice(0, 9)}…`
                            : item.group}
                        </text>
                      </g>
                    )
                  })}
                </>
              )
            })()}
          </svg>
        </div>
      </div>
    )
  }

  // 2. PIE CHART
  if (chartType === 'pie') {
    const grouped = computeGroupBy(rows, xColumn, yColumn).slice(0, 7)
    const values = grouped.map((g) =>
      aggregation === 'sum' ? g.sum : aggregation === 'avg' ? g.avg : g.count,
    )
    const total = values.reduce((s, v) => s + Math.max(v, 0), 0) || 1
    const cx = 210
    const cy = 155
    const r = 108

    const slices = grouped.map((g, idx) => {
      const val = Math.max(values[idx], 0)
      const prevSum = values
        .slice(0, idx)
        .reduce((sum, v) => sum + Math.max(v, 0), 0)
      const startAngle = -Math.PI / 2 + (prevSum / total) * Math.PI * 2
      const angle = (val / total) * Math.PI * 2
      const endAngle = startAngle + angle

      const x1 = cx + r * Math.cos(startAngle)
      const y1 = cy + r * Math.sin(startAngle)
      const x2 = cx + r * Math.cos(endAngle)
      const y2 = cy + r * Math.sin(endAngle)
      const largeArc = angle > Math.PI ? 1 : 0
      const path =
        grouped.length === 1
          ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
          : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`

      return {
        label: g.group,
        value: val,
        pct: ((val / total) * 100).toFixed(1),
        color: RESTRAINED_PALETTE[idx % RESTRAINED_PALETTE.length],
        path,
      }
    })

    const activeSlice = hoverIdx !== null ? slices[hoverIdx] : slices[0]

    return (
      <div className="chart-stack">
        {activeSlice && (
          <div className="chart-readout">
            <div className="chart-readout__item">
              <span className="chart-readout__label">{xColumn}</span>
              <strong className="chart-readout__val">{activeSlice.label}</strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Share</span>
              <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
                {activeSlice.pct}%
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Value</span>
              <strong className="chart-readout__val tabular-nums">
                {activeSlice.value.toLocaleString()}
              </strong>
            </div>
          </div>
        )}

        <div className="chart-wrapper">
          <svg
            ref={svgRef}
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Pie chart of ${yColumn} by ${xColumn}`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {slices.map((slice, idx) => (
              <path
                key={slice.label}
                d={slice.path}
                fill={slice.color}
                stroke="#212121"
                strokeWidth={2}
                opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.45}
                onMouseEnter={() => setHoverIdx(idx)}
                style={{ cursor: 'pointer' }}
              />
            ))}
            <circle cx={cx} cy={cy} r={52} fill="#2A2A2A" />
            <text
              x={cx}
              y={cy - 4}
              textAnchor="middle"
              fill="#A1A1AA"
              fontSize={11}
            >
              Total
            </text>
            <text
              x={cx}
              y={cy + 14}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize={14}
              fontWeight={600}
              className="tabular-nums"
            >
              {formatShortNumber(total)}
            </text>

            {slices.map((slice, idx) => {
              const ly = 58 + idx * 32
              return (
                <g
                  key={slice.label}
                  onMouseEnter={() => setHoverIdx(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={390}
                    y={ly - 10}
                    width={12}
                    height={12}
                    rx={3}
                    fill={slice.color}
                  />
                  <text x={412} y={ly} fill="#FFFFFF" fontSize={12.5}>
                    {slice.label}
                  </text>
                  <text
                    x={690}
                    y={ly}
                    textAnchor="end"
                    fill="#A1A1AA"
                    fontSize={12.5}
                    className="tabular-nums"
                  >
                    {slice.pct}% ({formatShortNumber(slice.value)})
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    )
  }

  // 3. SCATTER PLOT
  if (chartType === 'scatter') {
    const points = rows
      .map((r, idx) => {
        const xv = r[xColumn]
        const yv = r[yColumn]
        if (
          typeof xv === 'number' &&
          Number.isFinite(xv) &&
          typeof yv === 'number' &&
          Number.isFinite(yv)
        ) {
          return { idx, x: xv, y: yv, label: String(r[groupColumn] ?? `Row ${idx + 1}`) }
        }
        return null
      })
      .filter((p): p is { idx: number; x: number; y: number; label: string } => p !== null)

    if (points.length === 0) {
      return (
        <div className="empty-inline">
          Select two numerical columns for X-Axis and Y-Axis to render a scatter plot.
        </div>
      )
    }

    const minX = Math.min(...points.map((p) => p.x))
    const maxX = Math.max(...points.map((p) => p.x))
    const minY = Math.min(...points.map((p) => p.y))
    const maxY = Math.max(...points.map((p) => p.y))
    const spanX = maxX - minX || 1
    const spanY = maxY - minY || 1

    const activePt = hoverIdx !== null ? points[hoverIdx] : points[0]

    return (
      <div className="chart-stack">
        {activePt && (
          <div className="chart-readout">
            <div className="chart-readout__item">
              <span className="chart-readout__label">Record</span>
              <strong className="chart-readout__val">{activePt.label}</strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">{xColumn}</span>
              <strong className="chart-readout__val tabular-nums">
                {activePt.x}
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">{yColumn}</span>
              <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
                {activePt.y}
              </strong>
            </div>
          </div>
        )}

        <div className="chart-wrapper">
          <svg
            ref={svgRef}
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Scatter plot of ${yColumn} vs ${xColumn}`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const y = padTop + plotH - t * plotH
              const tickVal = minY + t * spanY
              return (
                <g key={i}>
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
                    {formatShortNumber(tickVal)}
                  </text>
                </g>
              )
            })}

            {[0, 0.5, 1].map((t, i) => {
              const x = padLeft + t * plotW
              const tickVal = minX + t * spanX
              return (
                <text
                  key={i}
                  x={x}
                  y={height - 14}
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {formatShortNumber(tickVal)}
                </text>
              )
            })}

            {points.map((pt, i) => {
              const cx = padLeft + ((pt.x - minX) / spanX) * plotW
              const cy = padTop + plotH - ((pt.y - minY) / spanY) * plotH
              return (
                <circle
                  key={`${pt.idx}-${i}`}
                  cx={cx}
                  cy={cy}
                  r={hoverIdx === i ? 6 : 4.5}
                  fill="#10A37F"
                  fillOpacity={0.8}
                  stroke="#212121"
                  strokeWidth={1.2}
                  onMouseEnter={() => setHoverIdx(i)}
                  style={{ cursor: 'pointer' }}
                />
              )
            })}
          </svg>
        </div>
      </div>
    )
  }

  // 4. HISTOGRAM
  if (chartType === 'histogram') {
    const colMeta = columns.find((c) => c.name === yColumn)
    if (!colMeta || colMeta.type !== 'number') {
      return (
        <div className="empty-inline">
          Select a numerical column on Y-Axis to compute a frequency histogram.
        </div>
      )
    }

    const profile = computeColumnProfile(rows, colMeta)
    const bins = profile.histogram
    const maxCount = Math.max(...bins.map((b) => b.count), 1)
    const activeBin = hoverIdx !== null ? bins[hoverIdx] : bins[0]

    return (
      <div className="chart-stack">
        {activeBin && (
          <div className="chart-readout">
            <div className="chart-readout__item">
              <span className="chart-readout__label">Bin Range ({yColumn})</span>
              <strong className="chart-readout__val tabular-nums">
                {activeBin.label}
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Frequency</span>
              <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
                {activeBin.count} rows
              </strong>
            </div>
          </div>
        )}

        <div className="chart-wrapper">
          <svg
            ref={svgRef}
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Histogram of ${yColumn}`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
              const val = Math.round(maxCount * t)
              const y = padTop + plotH - t * plotH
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
                    {val}
                  </text>
                </g>
              )
            })}

            {bins.map((bin, idx) => {
              const slotW = plotW / Math.max(bins.length, 1)
              const barW = slotW - 8
              const barH = (bin.count / maxCount) * plotH
              const x = padLeft + idx * slotW + 4
              const y = padTop + plotH - barH

              return (
                <g
                  key={bin.label}
                  onMouseEnter={() => setHoverIdx(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(barH, 2)}
                    rx={3}
                    fill={hoverIdx === idx ? '#14B88F' : '#10A37F'}
                  />
                  <text
                    x={x + barW / 2}
                    y={height - 14}
                    textAnchor="middle"
                    fill="#A1A1AA"
                    fontSize={11}
                    className="tabular-nums"
                  >
                    {bin.label}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    )
  }

  // 5. BOX PLOT
  if (chartType === 'boxplot') {
    const colMeta = columns.find((c) => c.name === yColumn)
    if (!colMeta || colMeta.type !== 'number') {
      return (
        <div className="empty-inline">
          Select a numerical column on Y-Axis to render a box plot.
        </div>
      )
    }

    const groups = Array.from(
      new Set(rows.map((r) => String(r[xColumn] ?? '(Missing)'))),
    ).slice(0, 6)

    const statsList = groups
      .map((grp) => {
        const subset = rows.filter(
          (r) => String(r[xColumn] ?? '(Missing)') === grp,
        )
        const prof = computeColumnProfile(subset, colMeta)
        return { grp, prof }
      })
      .filter((item) => item.prof.min !== null && item.prof.max !== null)

    if (statsList.length === 0) {
      return (
        <div className="empty-inline">
          Insufficient numerical data to compute quartiles.
        </div>
      )
    }

    const globalMin = Math.min(...statsList.map((s) => s.prof.min ?? 0))
    const globalMax = Math.max(...statsList.map((s) => s.prof.max ?? 1))
    const span = globalMax - globalMin || 1
    const getY = (v: number) => padTop + plotH - ((v - globalMin) / span) * plotH

    const activeBox = hoverIdx !== null ? statsList[hoverIdx] : statsList[0]

    return (
      <div className="chart-stack">
        {activeBox && (
          <div className="chart-readout">
            <div className="chart-readout__item">
              <span className="chart-readout__label">{xColumn}</span>
              <strong className="chart-readout__val">{activeBox.grp}</strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Min / Max</span>
              <strong className="chart-readout__val tabular-nums">
                {activeBox.prof.min} / {activeBox.prof.max}
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Q1 / Q3</span>
              <strong className="chart-readout__val tabular-nums">
                {activeBox.prof.q1} / {activeBox.prof.q3}
              </strong>
            </div>
            <div className="chart-readout__item">
              <span className="chart-readout__label">Median</span>
              <strong className="chart-readout__val chart-readout__val--accent tabular-nums">
                {activeBox.prof.median}
              </strong>
            </div>
          </div>
        )}

        <div className="chart-wrapper">
          <svg
            ref={svgRef}
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Box plot of ${yColumn} by ${xColumn}`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const v = globalMin + t * span
              const y = getY(v)
              return (
                <g key={i}>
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
                    {formatShortNumber(v)}
                  </text>
                </g>
              )
            })}

            {statsList.map((item, idx) => {
              const slotW = plotW / statsList.length
              const cx = padLeft + idx * slotW + slotW / 2
              const boxW = Math.min(44, slotW * 0.45)
              const yMin = getY(item.prof.min ?? 0)
              const yMax = getY(item.prof.max ?? 0)
              const yQ1 = getY(item.prof.q1 ?? 0)
              const yQ3 = getY(item.prof.q3 ?? 0)
              const yMed = getY(item.prof.median ?? 0)

              return (
                <g
                  key={item.grp}
                  onMouseEnter={() => setHoverIdx(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <line
                    x1={cx}
                    y1={yMax}
                    x2={cx}
                    y2={yMin}
                    stroke="#71717A"
                    strokeWidth={1.6}
                  />
                  <line
                    x1={cx - 10}
                    y1={yMax}
                    x2={cx + 10}
                    y2={yMax}
                    stroke="#71717A"
                    strokeWidth={1.6}
                  />
                  <line
                    x1={cx - 10}
                    y1={yMin}
                    x2={cx + 10}
                    y2={yMin}
                    stroke="#71717A"
                    strokeWidth={1.6}
                  />
                  <rect
                    x={cx - boxW / 2}
                    y={yQ3}
                    width={boxW}
                    height={Math.max(yQ1 - yQ3, 4)}
                    rx={4}
                    fill={
                      hoverIdx === idx
                        ? 'rgba(16, 163, 127, 0.36)'
                        : 'rgba(16, 163, 127, 0.22)'
                    }
                    stroke="#10A37F"
                    strokeWidth={1.8}
                  />
                  <line
                    x1={cx - boxW / 2}
                    y1={yMed}
                    x2={cx + boxW / 2}
                    y2={yMed}
                    stroke="#FFFFFF"
                    strokeWidth={2.2}
                  />
                  <text
                    x={cx}
                    y={height - 14}
                    textAnchor="middle"
                    fill="#A1A1AA"
                    fontSize={11}
                  >
                    {item.grp}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    )
  }

  // 6. HEATMAP (X column vs Group column aggregated by Y column)
  const xCats = Array.from(
    new Set(rows.map((r) => String(r[xColumn] ?? '(Missing)'))),
  ).slice(0, 6)
  const yCats = Array.from(
    new Set(rows.map((r) => String(r[groupColumn] ?? '(Missing)'))),
  ).slice(0, 5)

  const matrixValues = new Map<string, number>()
  let maxCell = 1
  for (const yc of yCats) {
    for (const xc of xCats) {
      const matching = rows.filter(
        (r) =>
          String(r[xColumn] ?? '(Missing)') === xc &&
          String(r[groupColumn] ?? '(Missing)') === yc,
      )
      const val =
        aggregation === 'count'
          ? matching.length
          : matching.reduce((s, r) => s + (Number(r[yColumn]) || 0), 0) /
            (aggregation === 'avg' ? Math.max(matching.length, 1) : 1)
      const rounded = Number(val.toFixed(1))
      matrixValues.set(`${yc}::${xc}`, rounded)
      if (rounded > maxCell) maxCell = rounded
    }
  }

  const heatPadLeft = 128
  const heatW = width - heatPadLeft - 24
  const heatH = height - 60
  const cellW = heatW / Math.max(xCats.length, 1)
  const cellH = heatH / Math.max(yCats.length, 1)

  return (
    <div className="chart-stack">
      <div className="chart-readout">
        <div className="chart-readout__item">
          <span className="chart-readout__label">Heatmap Matrix</span>
          <strong className="chart-readout__val">
            {groupColumn} × {xColumn}
          </strong>
        </div>
        <div className="chart-readout__item">
          <span className="chart-readout__label">Cell Metric</span>
          <strong className="chart-readout__val chart-readout__val--accent">
            {hoverInfo ?? `Hover a cell to inspect ${aggregation.toUpperCase()}(${yColumn})`}
          </strong>
        </div>
      </div>

      <div className="chart-wrapper">
        <svg
          ref={svgRef}
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Heatmap of ${yColumn} across ${groupColumn} and ${xColumn}`}
          onMouseLeave={() => setHoverInfo(null)}
        >
          {yCats.map((yc, rIdx) => (
            <g key={yc}>
              <text
                x={heatPadLeft - 10}
                y={24 + rIdx * cellH + cellH / 2 + 4}
                textAnchor="end"
                fill="#A1A1AA"
                fontSize={11.5}
              >
                {yc.length > 16 ? `${yc.slice(0, 15)}…` : yc}
              </text>
              {xCats.map((xc, cIdx) => {
                const val = matrixValues.get(`${yc}::${xc}`) ?? 0
                const intensity = maxCell > 0 ? val / maxCell : 0
                const x = heatPadLeft + cIdx * cellW + 3
                const y = 24 + rIdx * cellH + 3
                return (
                  <g
                    key={`${yc}-${xc}`}
                    onMouseEnter={() =>
                      setHoverInfo(`${yc} / ${xc}: ${val.toLocaleString()}`)
                    }
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={Math.max(cellW - 6, 8)}
                      height={Math.max(cellH - 6, 8)}
                      rx={5}
                      fill={`rgba(16, 163, 127, ${Math.max(0.08, intensity * 0.85)})`}
                      stroke="#3A3A3A"
                      strokeWidth={1}
                    />
                    <text
                      x={x + (cellW - 6) / 2}
                      y={y + (cellH - 6) / 2 + 4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={11}
                      className="tabular-nums"
                    >
                      {val > 0 ? formatShortNumber(val) : '0'}
                    </text>
                  </g>
                )
              })}
            </g>
          ))}

          {xCats.map((xc, cIdx) => (
            <text
              key={xc}
              x={heatPadLeft + cIdx * cellW + cellW / 2}
              y={height - 12}
              textAnchor="middle"
              fill="#A1A1AA"
              fontSize={11.5}
            >
              {xc}
            </text>
          ))}
        </svg>
      </div>
    </div>
  )
}
