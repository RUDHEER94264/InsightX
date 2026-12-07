import type {
  CellValue,
  DataRow,
  DatasetColumn,
  DatasetItem,
} from '../types/bi'

function inferColumnType(values: CellValue[]): DatasetColumn['type'] {
  const nonNull = values.filter((v) => v !== null && v !== '')
  if (nonNull.length === 0) return 'string'

  const allBool = nonNull.every(
    (v) =>
      typeof v === 'boolean' ||
      v === 'true' ||
      v === 'false' ||
      v === 'TRUE' ||
      v === 'FALSE',
  )
  if (allBool) return 'boolean'

  const allNumber = nonNull.every(
    (v) => typeof v === 'number' || (!Number.isNaN(Number(v)) && String(v).trim() !== ''),
  )
  if (allNumber) return 'number'

  const allDate = nonNull.every((v) => {
    const str = String(v).trim()
    return /^\d{4}-\d{2}-\d{2}/.test(str) && !Number.isNaN(Date.parse(str))
  })
  if (allDate) return 'timestamp'

  return 'string'
}

function coerceCell(raw: string, type: DatasetColumn['type']): CellValue {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'na') {
    return null
  }
  if (type === 'number') {
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  if (type === 'boolean') {
    if (trimmed.toLowerCase() === 'true') return true
    if (trimmed.toLowerCase() === 'false') return false
    return null
  }
  return trimmed
}

/**
 * Parses RFC-4180 style CSV text into structured columns and typed rows.
 */
export function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    const next = normalized[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentField)
      currentField = ''
    } else if (ch === '\n') {
      currentRow.push(currentField)
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow)
      }
      currentRow = []
      currentField = ''
    } else {
      currentField += ch
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow)
    }
  }

  return rows
}

export function buildDatasetFromMatrix(
  matrix: string[][],
  filename: string,
  sizeBytes: number,
  source: DatasetItem['source'],
  origin: DatasetItem['origin'] = 'uploaded',
  description?: string,
): DatasetItem {
  if (matrix.length < 2) {
    throw new Error('Dataset must contain a header row and at least one data row.')
  }

  const rawHeaders = matrix[0].map((h, idx) =>
    h.trim() ? h.trim() : `column_${idx + 1}`,
  )
  const dataLines = matrix.slice(1)

  const columns: DatasetColumn[] = rawHeaders.map((header, colIdx) => {
    const rawValues = dataLines.map((row) => {
      const val = (row[colIdx] ?? '').trim()
      return val === '' ? null : val
    })
    const inferredType = inferColumnType(rawValues)
    const nullCount = rawValues.filter((v) => v === null).length
    const nullPct =
      dataLines.length > 0
        ? Number(((nullCount / dataLines.length) * 100).toFixed(1))
        : 0

    return {
      name: header,
      type: inferredType,
      nullPct,
    }
  })

  const rows: DataRow[] = dataLines.map((line) => {
    const record: DataRow = {}
    columns.forEach((col, colIdx) => {
      record[col.name] = coerceCell(line[colIdx] ?? '', col.type)
    })
    return record
  })

  const missingTotal = columns.reduce(
    (sum, col) =>
      sum + rows.filter((r) => r[col.name] === null || r[col.name] === '').length,
    0,
  )

  const memoryKb = Math.max(1, Math.round((sizeBytes || JSON.stringify(rows).length) / 1024))
  const sizeLabel =
    memoryKb >= 1024 ? `${(memoryKb / 1024).toFixed(2)} MB` : `${memoryKb} KB`

  return {
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: filename.replace(/\.(csv|xlsx|xls)$/i, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
    origin,
    source,
    records: rows.length,
    sizeLabel,
    lastUpdated: 'Just now',
    status: missingTotal > 0 ? 'Needs Cleaning' : 'Ready',
    owner: origin === 'demo' ? 'InsightX Sample Workspace' : 'Uploaded File',
    description:
      description ??
      `Uploaded ${source} dataset (${rows.length.toLocaleString()} rows × ${columns.length} columns).`,
    columns,
    rows,
  }
}

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true)
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true)
}

interface ZipEntry {
  name: string
  compression: number
  compressedSize: number
  localHeaderOffset: number
}

function parseZipDirectory(buffer: ArrayBuffer): ZipEntry[] {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let eocdOffset = -1

  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset === -1) return []

  const totalEntries = readUint16LE(view, eocdOffset + 10)
  const cdOffset = readUint32LE(view, eocdOffset + 16)
  const entries: ZipEntry[] = []
  let cursor = cdOffset

  for (let idx = 0; idx < totalEntries && cursor + 46 <= bytes.length; idx++) {
    if (readUint32LE(view, cursor) !== 0x02014b50) break
    const compression = readUint16LE(view, cursor + 10)
    const compressedSize = readUint32LE(view, cursor + 20)
    const nameLen = readUint16LE(view, cursor + 28)
    const extraLen = readUint16LE(view, cursor + 30)
    const commentLen = readUint16LE(view, cursor + 32)
    const localHeaderOffset = readUint32LE(view, cursor + 42)
    const name = new TextDecoder().decode(
      bytes.slice(cursor + 46, cursor + 46 + nameLen),
    )
    entries.push({ name, compression, compressedSize, localHeaderOffset })
    cursor += 46 + nameLen + extraLen + commentLen
  }

  return entries
}

async function extractZipEntryText(
  buffer: ArrayBuffer,
  entry: ZipEntry,
): Promise<string> {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const offset = entry.localHeaderOffset
  const nameLen = readUint16LE(view, offset + 26)
  const extraLen = readUint16LE(view, offset + 28)
  const dataStart = offset + 30 + nameLen + extraLen
  const compressed = bytes.slice(dataStart, dataStart + entry.compressedSize)

  if (entry.compression === 0) {
    return new TextDecoder().decode(compressed)
  }

  if (entry.compression === 8 && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([compressed])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'))
    const text = await new Response(stream).text()
    return text
  }

  throw new Error('Unsupported Excel compression method in browser.')
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase()
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return Math.max(0, index - 1)
}

async function parseXlsxFile(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer()
  const entries = parseZipDirectory(buffer)
  const sheetEntry =
    entries.find((e) => e.name === 'xl/worksheets/sheet1.xml') ??
    entries.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))

  if (!sheetEntry) {
    throw new Error('Could not locate worksheet data in this .xlsx workbook.')
  }

  const sharedEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml')
  const sharedStrings: string[] = []
  if (sharedEntry) {
    const sharedXml = await extractZipEntryText(buffer, sharedEntry)
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml')
    const siNodes = Array.from(doc.getElementsByTagName('si'))
    siNodes.forEach((si) => {
      sharedStrings.push(si.textContent ?? '')
    })
  }

  const sheetXml = await extractZipEntryText(buffer, sheetEntry)
  const sheetDoc = new DOMParser().parseFromString(sheetXml, 'application/xml')
  const rowNodes = Array.from(sheetDoc.getElementsByTagName('row'))

  const matrix: string[][] = []
  let maxCols = 0

  rowNodes.forEach((rowNode) => {
    const rowArr: string[] = []
    const cellNodes = Array.from(rowNode.getElementsByTagName('c'))
    cellNodes.forEach((cell) => {
      const ref = cell.getAttribute('r') ?? ''
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length
      const type = cell.getAttribute('t')
      const vNode = cell.getElementsByTagName('v')[0]
      const isNode = cell.getElementsByTagName('is')[0]

      let value = ''
      if (type === 's' && vNode?.textContent) {
        value = sharedStrings[Number(vNode.textContent)] ?? ''
      } else if (type === 'inlineStr' && isNode) {
        value = isNode.textContent ?? ''
      } else if (vNode?.textContent) {
        value = vNode.textContent
      }

      rowArr[colIdx] = value
      if (colIdx + 1 > maxCols) maxCols = colIdx + 1
    })

    if (rowArr.some((c) => (c ?? '').trim() !== '')) {
      matrix.push(rowArr)
    }
  })

  return matrix.map((r) => {
    const padded = new Array<string>(maxCols).fill('')
    for (let i = 0; i < maxCols; i++) {
      padded[i] = r[i] ?? ''
    }
    return padded
  })
}

export async function parseUploadedFile(file: File): Promise<DatasetItem> {
  const lower = file.name.toLowerCase()

  if (lower.endsWith('.csv')) {
    const text = await file.text()
    const matrix = parseCsvMatrix(text)
    return buildDatasetFromMatrix(matrix, file.name, file.size, 'CSV Upload', 'uploaded')
  }

  if (lower.endsWith('.xlsx')) {
    const matrix = await parseXlsxFile(file)
    return buildDatasetFromMatrix(
      matrix,
      file.name,
      file.size,
      'Warehouse Export',
      'uploaded',
      `Uploaded Excel (.xlsx) sheet (${Math.max(0, matrix.length - 1)} rows).`,
    )
  }

  if (lower.endsWith('.xls')) {
    throw new Error(
      'Legacy binary .xls files require the Python + FastAPI backend parser. Save as .csv or .xlsx to inspect client-side.',
    )
  }

  throw new Error('Unsupported file format. Please upload a .csv or .xlsx file.')
}

export function exportRowsToCsv(columns: string[], rows: DataRow[]): string {
  const headerLine = columns
    .map((c) => `"${c.replace(/"/g, '""')}"`)
    .join(',')
  const bodyLines = rows.map((row) =>
    columns
      .map((col) => {
        const val = row[col]
        if (val === null || val === undefined) return ''
        return `"${String(val).replace(/"/g, '""')}"`
      })
      .join(','),
  )
  return [headerLine, ...bodyLines].join('\n')
}

export function exportRowsToExcelXml(
  sheetName: string,
  columns: string[],
  rows: DataRow[],
): string {
  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  const headerCells = columns
    .map(
      (col) =>
        `<Cell><Data ss:Type="String">${escapeXml(col)}</Data></Cell>`,
    )
    .join('')

  const dataRows = rows
    .map((row) => {
      const cells = columns
        .map((col) => {
          const val = row[col]
          if (val === null || val === undefined) {
            return '<Cell><Data ss:Type="String"></Data></Cell>'
          }
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<Cell><Data ss:Type="Number">${val}</Data></Cell>`
          }
          return `<Cell><Data ss:Type="String">${escapeXml(String(val))}</Data></Cell>`
        })
        .join('')
      return `<Row>${cells}</Row>`
    })
    .join('')

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${escapeXml(sheetName.slice(0, 31) || 'InsightX')}">
  <Table>
   <Row>${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
