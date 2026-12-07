import type {
  CellValue,
  DataRow,
  DatasetColumn,
  DatasetItem,
} from '../types/bi'

export interface HistogramBin {
  label: string
  min: number
  max: number
  count: number
}

export interface CategoryFrequency {
  value: string
  count: number
  pct: number
}

export interface ColumnProfile {
  name: string
  type: DatasetColumn['type']
  totalRows: number
  nonNullCount: number
  missingCount: number
  missingPct: number
  uniqueCount: number
  mode: string
  min: number | null
  max: number | null
  mean: number | null
  median: number | null
  variance: number | null
  stdDev: number | null
  q1: number | null
  q3: number | null
  iqr: number | null
  histogram: HistogramBin[]
  topValues: CategoryFrequency[]
}

export interface DatasetQualitySummary {
  totalRows: number
  totalColumns: number
  missingCells: number
  missingPct: number
  duplicateRows: number
  qualityScore: number
}

export interface GroupByResult {
  group: string
  count: number
  sum: number
  avg: number
  min: number
  max: number
}

export interface OutlierPoint {
  rowIndex: number
  label: string
  value: number
  boundType: 'High' | 'Low'
}

export type TargetColumnType = 'string' | 'number' | 'boolean' | 'timestamp'

export interface CleaningOperationConfig {
  selectedColumns: string[]
  removeDuplicates: boolean
  trimWhitespace: boolean
  removeRowsWithMissing: boolean
  numericFillStrategy: 'none' | 'mean' | 'median' | 'zero'
  categoricalFillValue: string
  applyCategoricalFill: boolean
  typeConversions: Record<string, TargetColumnType>
}

export interface CleaningAuditLog {
  operation: string
  affected: number
  details: string
}

export interface CleaningPreviewResult {
  before: DatasetQualitySummary
  after: DatasetQualitySummary
  audit: CleaningAuditLog[]
  cleanedColumns: DatasetColumn[]
  cleanedRows: DataRow[]
}

function isMissing(val: CellValue): boolean {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '')
}

function sortedNumeric(values: number[]): number[] {
  return [...values].sort((a, b) => a - b)
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  if (sorted.length === 1) return sorted[0]
  const index = (sorted.length - 1) * p
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

export function countDuplicateRows(rows: DataRow[], columns: DatasetColumn[]): number {
  const seen = new Set<string>()
  let duplicates = 0
  const colNames = columns.map((c) => c.name)

  for (const row of rows) {
    const key = colNames.map((name) => String(row[name] ?? '')).join('|~|')
    if (seen.has(key)) {
      duplicates++
    } else {
      seen.add(key)
    }
  }
  return duplicates
}

export function computeDatasetQualitySummary(
  rows: DataRow[],
  columns: DatasetColumn[],
): DatasetQualitySummary {
  const totalRows = rows.length
  const totalColumns = columns.length
  const totalCells = totalRows * totalColumns

  let missingCells = 0
  for (const row of rows) {
    for (const col of columns) {
      if (isMissing(row[col.name])) missingCells++
    }
  }

  const missingPct =
    totalCells > 0 ? Number(((missingCells / totalCells) * 100).toFixed(1)) : 0
  const duplicateRows = countDuplicateRows(rows, columns)
  const duplicatePct = totalRows > 0 ? (duplicateRows / totalRows) * 100 : 0

  const rawScore = Math.max(0, 100 - missingPct * 1.4 - duplicatePct * 1.2)
  const qualityScore = totalRows === 0 ? 0 : Number(rawScore.toFixed(1))

  return {
    totalRows,
    totalColumns,
    missingCells,
    missingPct,
    duplicateRows,
    qualityScore,
  }
}

export function computeColumnProfile(
  rows: DataRow[],
  col: DatasetColumn,
): ColumnProfile {
  const totalRows = rows.length
  const nonNullVals: CellValue[] = []
  let missingCount = 0
  const freqMap = new Map<string, number>()

  for (const row of rows) {
    const val = row[col.name]
    if (isMissing(val)) {
      missingCount++
    } else {
      nonNullVals.push(val)
      const label = String(val)
      freqMap.set(label, (freqMap.get(label) ?? 0) + 1)
    }
  }

  const nonNullCount = nonNullVals.length
  const missingPct =
    totalRows > 0 ? Number(((missingCount / totalRows) * 100).toFixed(1)) : 0
  const uniqueCount = freqMap.size

  const sortedFreqs = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([value, count]) => ({
      value,
      count,
      pct: nonNullCount > 0 ? Number(((count / nonNullCount) * 100).toFixed(1)) : 0,
    }))

  const mode = sortedFreqs[0]?.value ?? '—'

  if (col.type !== 'number') {
    return {
      name: col.name,
      type: col.type,
      totalRows,
      nonNullCount,
      missingCount,
      missingPct,
      uniqueCount,
      mode,
      min: null,
      max: null,
      mean: null,
      median: null,
      variance: null,
      stdDev: null,
      q1: null,
      q3: null,
      iqr: null,
      histogram: [],
      topValues: sortedFreqs.slice(0, 8),
    }
  }

  const nums = nonNullVals
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n))

  if (nums.length === 0) {
    return {
      name: col.name,
      type: col.type,
      totalRows,
      nonNullCount: 0,
      missingCount,
      missingPct,
      uniqueCount: 0,
      mode: '—',
      min: null,
      max: null,
      mean: null,
      median: null,
      variance: null,
      stdDev: null,
      q1: null,
      q3: null,
      iqr: null,
      histogram: [],
      topValues: [],
    }
  }

  const sorted = sortedNumeric(nums)
  const min = sorted[0]
  const max = sorted[sorted.length - 1]
  const sum = nums.reduce((acc, n) => acc + n, 0)
  const mean = sum / nums.length
  const median = percentile(sorted, 0.5)
  const q1 = percentile(sorted, 0.25)
  const q3 = percentile(sorted, 0.75)
  const iqr = q3 - q1
  const variance =
    nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length
  const stdDev = Math.sqrt(variance)

  const binCount = Math.min(6, Math.max(3, uniqueCount))
  const range = max - min || 1
  const binWidth = range / binCount
  const histogram: HistogramBin[] = Array.from({ length: binCount }, (_, idx) => {
    const bMin = min + idx * binWidth
    const bMax = idx === binCount - 1 ? max : min + (idx + 1) * binWidth
    const count = nums.filter((n) =>
      idx === binCount - 1 ? n >= bMin && n <= bMax : n >= bMin && n < bMax,
    ).length
    return {
      label: `${bMin.toFixed(0)}–${bMax.toFixed(0)}`,
      min: bMin,
      max: bMax,
      count,
    }
  })

  return {
    name: col.name,
    type: col.type,
    totalRows,
    nonNullCount,
    missingCount,
    missingPct,
    uniqueCount,
    mode,
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    mean: Number(mean.toFixed(2)),
    median: Number(median.toFixed(2)),
    variance: Number(variance.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    q1: Number(q1.toFixed(2)),
    q3: Number(q3.toFixed(2)),
    iqr: Number(iqr.toFixed(2)),
    histogram,
    topValues: sortedFreqs.slice(0, 6),
  }
}

export function computePearsonCorrelation(
  rows: DataRow[],
  colA: string,
  colB: string,
): number | null {
  const pairs: Array<[number, number]> = []
  for (const row of rows) {
    const a = row[colA]
    const b = row[colB]
    if (
      typeof a === 'number' &&
      Number.isFinite(a) &&
      typeof b === 'number' &&
      Number.isFinite(b)
    ) {
      pairs.push([a, b])
    }
  }
  if (pairs.length < 2) return null

  const n = pairs.length
  const meanA = pairs.reduce((s, p) => s + p[0], 0) / n
  const meanB = pairs.reduce((s, p) => s + p[1], 0) / n

  let num = 0
  let denA = 0
  let denB = 0
  for (const [a, b] of pairs) {
    const da = a - meanA
    const db = b - meanB
    num += da * db
    denA += da * da
    denB += db * db
  }

  const denom = Math.sqrt(denA * denB)
  if (denom === 0) return null
  return Number((num / denom).toFixed(3))
}

export function computeGroupBy(
  rows: DataRow[],
  groupCol: string,
  metricCol: string,
): GroupByResult[] {
  const buckets = new Map<string, number[]>()

  for (const row of rows) {
    const rawGroup = row[groupCol]
    const groupKey = isMissing(rawGroup) ? '(Missing)' : String(rawGroup)
    const rawVal = row[metricCol]
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal)
    const list = buckets.get(groupKey) ?? []
    if (!isMissing(rawVal) && Number.isFinite(num)) {
      list.push(num)
    }
    buckets.set(groupKey, list)
  }

  return Array.from(buckets.entries())
    .map(([group, vals]) => {
      const count = vals.length
      const sum = vals.reduce((s, v) => s + v, 0)
      const avg = count > 0 ? sum / count : 0
      const min = count > 0 ? Math.min(...vals) : 0
      const max = count > 0 ? Math.max(...vals) : 0
      return {
        group,
        count,
        sum: Number(sum.toFixed(2)),
        avg: Number(avg.toFixed(2)),
        min: Number(min.toFixed(2)),
        max: Number(max.toFixed(2)),
      }
    })
    .sort((a, b) => b.sum - a.sum)
}

export function detectOutliersIqr(
  rows: DataRow[],
  colName: string,
  labelCol?: string,
): OutlierPoint[] {
  const entries: Array<{ rowIndex: number; label: string; value: number }> = []
  rows.forEach((row, idx) => {
    const val = row[colName]
    if (typeof val === 'number' && Number.isFinite(val)) {
      const lbl = labelCol && !isMissing(row[labelCol]) ? String(row[labelCol]) : `Row ${idx + 1}`
      entries.push({ rowIndex: idx + 1, label: lbl, value: val })
    }
  })

  if (entries.length < 4) return []
  const sorted = sortedNumeric(entries.map((e) => e.value))
  const q1 = percentile(sorted, 0.25)
  const q3 = percentile(sorted, 0.75)
  const iqr = q3 - q1
  if (iqr === 0) return []

  const lowerBound = q1 - 1.5 * iqr
  const upperBound = q3 + 1.5 * iqr

  return entries
    .filter((e) => e.value < lowerBound || e.value > upperBound)
    .map((e) => ({
      ...e,
      boundType: e.value > upperBound ? 'High' : 'Low',
    }))
}

export function previewCleaningOperations(
  dataset: DatasetItem,
  config: CleaningOperationConfig,
): CleaningPreviewResult {
  const before = computeDatasetQualitySummary(dataset.rows, dataset.columns)
  const audit: CleaningAuditLog[] = []
  const selectedSet = new Set(config.selectedColumns)

  let workingColumns: DatasetColumn[] = dataset.columns.map((col) => {
    const targetType = config.typeConversions[col.name]
    if (selectedSet.has(col.name) && targetType && targetType !== col.type) {
      return { ...col, type: targetType }
    }
    return { ...col }
  })

  let workingRows: DataRow[] = dataset.rows.map((r) => ({ ...r }))

  // 1. Type conversions
  let convertedCells = 0
  for (const col of workingColumns) {
    const targetType = config.typeConversions[col.name]
    const originalCol = dataset.columns.find((c) => c.name === col.name)
    if (
      selectedSet.has(col.name) &&
      targetType &&
      originalCol &&
      targetType !== originalCol.type
    ) {
      for (const row of workingRows) {
        const val = row[col.name]
        if (isMissing(val)) continue
        if (targetType === 'number') {
          const parsed = Number(String(val).replace(/[$,%]/g, '').trim())
          row[col.name] = Number.isFinite(parsed) ? parsed : null
          convertedCells++
        } else if (targetType === 'string') {
          row[col.name] = String(val)
          convertedCells++
        } else if (targetType === 'boolean') {
          const s = String(val).toLowerCase().trim()
          row[col.name] = s === 'true' || s === '1' || s === 'yes'
          convertedCells++
        } else {
          row[col.name] = String(val)
          convertedCells++
        }
      }
    }
  }
  if (convertedCells > 0) {
    audit.push({
      operation: 'Type conversion',
      affected: convertedCells,
      details: `Converted ${convertedCells} cell values to updated column types.`,
    })
  }

  // 2. Trim whitespace
  if (config.trimWhitespace) {
    let trimmed = 0
    for (const row of workingRows) {
      for (const col of workingColumns) {
        if (!selectedSet.has(col.name)) continue
        const val = row[col.name]
        if (typeof val === 'string' && val !== val.trim()) {
          row[col.name] = val.trim()
          trimmed++
        }
      }
    }
    if (trimmed > 0) {
      audit.push({
        operation: 'Trim whitespace',
        affected: trimmed,
        details: `Stripped leading/trailing spaces across ${trimmed} cells.`,
      })
    }
  }

  // 3. Remove duplicates
  if (config.removeDuplicates) {
    const seen = new Set<string>()
    const deduped: DataRow[] = []
    let removed = 0
    const colNames = workingColumns.map((c) => c.name)

    for (const row of workingRows) {
      const key = colNames.map((n) => String(row[n] ?? '')).join('|~|')
      if (seen.has(key)) {
        removed++
      } else {
        seen.add(key)
        deduped.push(row)
      }
    }
    workingRows = deduped
    if (removed > 0) {
      audit.push({
        operation: 'Remove duplicate records',
        affected: removed,
        details: `Removed ${removed} exact duplicate rows.`,
      })
    }
  }

  // 4. Fill missing numerical values
  if (config.numericFillStrategy !== 'none') {
    let filledNumeric = 0
    for (const col of workingColumns) {
      if (!selectedSet.has(col.name) || col.type !== 'number') continue
      const validNums = workingRows
        .map((r) => r[col.name])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))

      let fillVal = 0
      if (config.numericFillStrategy === 'mean' && validNums.length > 0) {
        fillVal = Number(
          (validNums.reduce((s, n) => s + n, 0) / validNums.length).toFixed(2),
        )
      } else if (config.numericFillStrategy === 'median' && validNums.length > 0) {
        fillVal = Number(percentile(sortedNumeric(validNums), 0.5).toFixed(2))
      }

      for (const row of workingRows) {
        if (isMissing(row[col.name])) {
          row[col.name] = fillVal
          filledNumeric++
        }
      }
    }
    if (filledNumeric > 0) {
      audit.push({
        operation: `Impute numeric (${config.numericFillStrategy})`,
        affected: filledNumeric,
        details: `Filled ${filledNumeric} missing numeric cells using ${config.numericFillStrategy}.`,
      })
    }
  }

  // 5. Fill missing categorical values
  if (config.applyCategoricalFill) {
    let filledCat = 0
    const replacement = config.categoricalFillValue.trim() || 'Unknown'
    for (const col of workingColumns) {
      if (!selectedSet.has(col.name) || col.type === 'number') continue
      for (const row of workingRows) {
        if (isMissing(row[col.name])) {
          row[col.name] = replacement
          filledCat++
        }
      }
    }
    if (filledCat > 0) {
      audit.push({
        operation: 'Fill categorical nulls',
        affected: filledCat,
        details: `Replaced ${filledCat} missing categorical values with "${replacement}".`,
      })
    }
  }

  // 6. Remove rows with remaining missing values in selected columns
  if (config.removeRowsWithMissing) {
    const beforeCount = workingRows.length
    workingRows = workingRows.filter((row) =>
      workingColumns
        .filter((col) => selectedSet.has(col.name))
        .every((col) => !isMissing(row[col.name])),
    )
    const dropped = beforeCount - workingRows.length
    if (dropped > 0) {
      audit.push({
        operation: 'Drop rows with missing values',
        affected: dropped,
        details: `Removed ${dropped} rows containing null values in selected columns.`,
      })
    }
  }

  workingColumns = workingColumns.map((col) => {
    const missing = workingRows.filter((r) => isMissing(r[col.name])).length
    return {
      ...col,
      nullPct:
        workingRows.length > 0
          ? Number(((missing / workingRows.length) * 100).toFixed(1))
          : 0,
    }
  })

  const after = computeDatasetQualitySummary(workingRows, workingColumns)

  return {
    before,
    after,
    audit,
    cleanedColumns: workingColumns,
    cleanedRows: workingRows,
  }
}
