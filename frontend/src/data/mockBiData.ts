import type { DataRow, DatasetColumn, DatasetItem } from '../types/bi'

/**
 * Single consistent fictional demonstration dataset (`DEMO DATA`).
 * All KPIs, profiling metrics, cleaning previews, charts, and reports
 * are computed directly from these 30 sample order records.
 *
 * Includes intentional data quality issues (2 duplicate rows, 4 missing cells,
 * 2 untrimmed whitespace values, and 1 high-value order outlier) so Data Profiling,
 * Data Cleaning, and Outlier Detection operate on genuine record-level values.
 */
const DEMO_COLUMNS: DatasetColumn[] = [
  { name: 'order_id', type: 'string', nullPct: 0 },
  { name: 'order_date', type: 'timestamp', nullPct: 0 },
  { name: 'region', type: 'string', nullPct: 6.7 },
  { name: 'category', type: 'string', nullPct: 0 },
  { name: 'customer_segment', type: 'string', nullPct: 0 },
  { name: 'units_sold', type: 'number', nullPct: 0 },
  { name: 'unit_price', type: 'number', nullPct: 3.3 },
  { name: 'order_total', type: 'number', nullPct: 0 },
  { name: 'gross_margin_pct', type: 'number', nullPct: 0 },
  { name: 'discount_pct', type: 'number', nullPct: 3.3 },
]

const DEMO_ROWS: DataRow[] = [
  { order_id: 'ORD-1001', order_date: '2026-01-12', region: 'North', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 4, unit_price: 420, order_total: 1680, gross_margin_pct: 68.4, discount_pct: 5 },
  { order_id: 'ORD-1002', order_date: '2026-01-24', region: 'East', category: 'Hardware Sensor', customer_segment: 'SMB', units_sold: 6, unit_price: 185, order_total: 1110, gross_margin_pct: 41.2, discount_pct: 0 },
  { order_id: 'ORD-1003', order_date: '2026-02-05', region: 'West', category: 'Consulting', customer_segment: 'Enterprise', units_sold: 12, unit_price: 250, order_total: 3000, gross_margin_pct: 54.0, discount_pct: 10 },
  { order_id: 'ORD-1004', order_date: '2026-02-18', region: 'South', category: 'Analytics License', customer_segment: 'SMB', units_sold: 2, unit_price: 420, order_total: 840, gross_margin_pct: 67.5, discount_pct: 0 },
  { order_id: 'ORD-1005', order_date: '2026-03-04', region: ' North ', category: 'Hardware Sensor', customer_segment: 'Mid-Market', units_sold: 8, unit_price: 185, order_total: 1480, gross_margin_pct: 42.1, discount_pct: 5 },
  { order_id: 'ORD-1006', order_date: '2026-03-19', region: 'East', category: 'Analytics License', customer_segment: 'Enterprise', units_sold: 10, unit_price: 420, order_total: 4200, gross_margin_pct: 70.2, discount_pct: 8 },
  { order_id: 'ORD-1007', order_date: '2026-04-07', region: null, category: 'Consulting', customer_segment: 'Mid-Market', units_sold: 5, unit_price: 250, order_total: 1250, gross_margin_pct: 52.8, discount_pct: 0 },
  { order_id: 'ORD-1008', order_date: '2026-04-21', region: 'West', category: 'Hardware Sensor', customer_segment: 'SMB', units_sold: 5, unit_price: 185, order_total: 925, gross_margin_pct: 40.5, discount_pct: 0 },
  { order_id: 'ORD-1009', order_date: '2026-05-09', region: 'South', category: 'Analytics License', customer_segment: 'Enterprise', units_sold: 8, unit_price: 420, order_total: 3360, gross_margin_pct: 69.0, discount_pct: 5 },
  { order_id: 'ORD-1010', order_date: '2026-05-22', region: 'North', category: 'Consulting', customer_segment: 'SMB', units_sold: 3, unit_price: 250, order_total: 750, gross_margin_pct: 51.4, discount_pct: 0 },
  { order_id: 'ORD-1011', order_date: '2026-06-06', region: 'East', category: 'Hardware Sensor', customer_segment: 'Mid-Market', units_sold: 9, unit_price: 185, order_total: 1665, gross_margin_pct: 42.6, discount_pct: 4 },
  { order_id: 'ORD-1012', order_date: '2026-06-18', region: 'West', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 5, unit_price: 420, order_total: 2100, gross_margin_pct: 68.9, discount_pct: 5 },
  { order_id: 'ORD-1012', order_date: '2026-06-18', region: 'West', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 5, unit_price: 420, order_total: 2100, gross_margin_pct: 68.9, discount_pct: 5 },
  { order_id: 'ORD-1013', order_date: '2026-07-03', region: 'South', category: 'Consulting', customer_segment: 'Enterprise', units_sold: 11, unit_price: 250, order_total: 2750, gross_margin_pct: 55.1, discount_pct: 8 },
  { order_id: 'ORD-1014', order_date: '2026-07-17', region: 'North', category: 'Analytics License', customer_segment: 'SMB', units_sold: 3, unit_price: null, order_total: 1260, gross_margin_pct: 67.1, discount_pct: 0 },
  { order_id: 'ORD-1015', order_date: '2026-08-02', region: 'East', category: 'Hardware Sensor', customer_segment: 'Enterprise', units_sold: 14, unit_price: 185, order_total: 2590, gross_margin_pct: 43.4, discount_pct: 6 },
  { order_id: 'ORD-1016', order_date: '2026-08-19', region: 'West', category: 'Analytics License', customer_segment: 'Enterprise', units_sold: 18, unit_price: 420, order_total: 7560, gross_margin_pct: 71.5, discount_pct: 12 },
  { order_id: 'ORD-1017', order_date: '2026-09-08', region: 'South', category: 'Hardware Sensor', customer_segment: 'Mid-Market', units_sold: 7, unit_price: 185, order_total: 1295, gross_margin_pct: 41.8, discount_pct: 0 },
  { order_id: 'ORD-1018', order_date: '2026-09-24', region: 'North', category: 'Consulting', customer_segment: 'Enterprise', units_sold: 9, unit_price: 250, order_total: 2250, gross_margin_pct: 54.6, discount_pct: null },
  { order_id: 'ORD-1019', order_date: '2026-10-05', region: ' East ', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 6, unit_price: 420, order_total: 2520, gross_margin_pct: 69.2, discount_pct: 5 },
  { order_id: 'ORD-1020', order_date: '2026-10-16', region: 'West', category: 'Hardware Sensor', customer_segment: 'SMB', units_sold: 4, unit_price: 185, order_total: 740, gross_margin_pct: 40.9, discount_pct: 0 },
  { order_id: 'ORD-1021', order_date: '2026-10-28', region: null, category: 'Analytics License', customer_segment: 'Enterprise', units_sold: 9, unit_price: 420, order_total: 3780, gross_margin_pct: 70.1, discount_pct: 8 },
  { order_id: 'ORD-1022', order_date: '2026-11-04', region: 'North', category: 'Hardware Sensor', customer_segment: 'Mid-Market', units_sold: 10, unit_price: 185, order_total: 1850, gross_margin_pct: 42.9, discount_pct: 4 },
  { order_id: 'ORD-1023', order_date: '2026-11-15', region: 'South', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 6, unit_price: 420, order_total: 2520, gross_margin_pct: 68.7, discount_pct: 5 },
  { order_id: 'ORD-1024', order_date: '2026-11-26', region: 'East', category: 'Consulting', customer_segment: 'Enterprise', units_sold: 8, unit_price: 250, order_total: 2000, gross_margin_pct: 53.9, discount_pct: 5 },
  { order_id: 'ORD-1025', order_date: '2026-12-01', region: 'West', category: 'Analytics License', customer_segment: 'Enterprise', units_sold: 7, unit_price: 420, order_total: 2940, gross_margin_pct: 69.8, discount_pct: 6 },
  { order_id: 'ORD-1026', order_date: '2026-12-03', region: 'North', category: 'Analytics License', customer_segment: 'Mid-Market', units_sold: 5, unit_price: 420, order_total: 2100, gross_margin_pct: 68.5, discount_pct: 4 },
  { order_id: 'ORD-1027', order_date: '2026-12-05', region: 'South', category: 'Hardware Sensor', customer_segment: 'SMB', units_sold: 6, unit_price: 185, order_total: 1110, gross_margin_pct: 41.3, discount_pct: 0 },
  { order_id: 'ORD-1027', order_date: '2026-12-05', region: 'South', category: 'Hardware Sensor', customer_segment: 'SMB', units_sold: 6, unit_price: 185, order_total: 1110, gross_margin_pct: 41.3, discount_pct: 0 },
  { order_id: 'ORD-1028', order_date: '2026-12-07', region: 'East', category: 'Consulting', customer_segment: 'Mid-Market', units_sold: 6, unit_price: 250, order_total: 1500, gross_margin_pct: 53.4, discount_pct: 5 },
]

export function createDemoDataset(): DatasetItem {
  return {
    id: 'demo-retail-orders-2026',
    name: 'demo_retail_orders_2026',
    origin: 'demo',
    source: 'Demo CSV',
    records: DEMO_ROWS.length,
    sizeLabel: '14 KB',
    lastUpdated: 'Sample Snapshot',
    status: 'Needs Cleaning',
    owner: 'DEMO DATA',
    description:
      'Consistent fictional B2B order sample (30 records) with intentional nulls, duplicates, whitespace, and 1 outlier for profiling & cleaning verification.',
    columns: DEMO_COLUMNS.map((c) => ({ ...c })),
    rows: DEMO_ROWS.map((r) => ({ ...r })),
  }
}
