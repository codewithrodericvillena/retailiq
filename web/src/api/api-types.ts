/** Mirrors the response models in src/retailiq/api.py. Dates are ISO `YYYY-MM-DD` strings. */

export type Comparison = 'previous_year' | 'previous_period';

export type Grain = 'day' | 'month' | 'year';

export type DateRange = { start: string; end: string };

export type Dataset = {
  first_date: string | null;
  last_date: string | null;
  regions: string[];
  categories: string[];
  last_loaded_at: string | null;
};

export type TrendPoint = {
  period_start: string;
  is_partial: boolean;
  net_revenue: number;
  comparison_net_revenue: number | null;
};

type Report = {
  period: DateRange;
  comparison_period: DateRange | null;
  granularity: Grain;
  trend: TrendPoint[];
};

export type Metrics = {
  net_revenue: number;
  gross_profit: number;
  orders: number;
  gross_margin: number | null;
  average_order_value: number | null;
  return_rate: number | null;
};

export type StorePerformance = {
  store_code: string;
  store_name: string;
  region: string;
  store_type: string;
  totals: Metrics;
  comparison_totals: Metrics | null;
};

export type Overview = Report & {
  totals: Metrics;
  comparison_totals: Metrics | null;
  stores: StorePerformance[];
};

export type SalesMetrics = {
  gross_sales: number;
  discounts: number;
  refunds: number;
  net_revenue: number;
  gross_profit: number;
  units_sold: number;
  gross_margin: number | null;
  discount_rate: number | null;
  return_rate: number | null;
};

/** One category, region or product. */
export type SalesMember = {
  key: string;
  name: string;
  category: string | null;
  totals: SalesMetrics;
  comparison_totals: SalesMetrics | null;
};

export type Sales = Report & {
  totals: SalesMetrics;
  comparison_totals: SalesMetrics | null;
  categories: SalesMember[];
  regions: SalesMember[];
  products: SalesMember[];
};

/** Stock at one count. Items are store-product pairs; cover is null without recent sales. */
export type StockMetrics = {
  items: number;
  units_on_hand: number;
  inventory_value: number;
  items_below_reorder: number;
  items_out_of_stock: number;
  /** Units sold in the weeks before the count, the basis of cover. */
  units_sold: number;
  weeks_of_cover: number | null;
};

/** One category, region or product. */
export type StockMember = {
  key: string;
  name: string;
  category: string | null;
  totals: StockMetrics;
  comparison_totals: StockMetrics | null;
};

export type StockAlert = {
  store_code: string;
  store_name: string;
  region: string;
  product_code: string;
  product_name: string;
  category: string;
  quantity_on_hand: number;
  reorder_point: number;
  is_out_of_stock: boolean;
  units_sold: number;
  weeks_of_cover: number | null;
};

export type StockCount = {
  snapshot_date: string;
  inventory_value: number;
  units_on_hand: number;
  items_below_reorder: number;
};

export type Inventory = {
  period: DateRange;
  comparison_period: DateRange | null;
  /** Null when the data has no count on or before the end of the period. */
  as_of: string | null;
  comparison_as_of: string | null;
  cover_weeks: number;
  totals: StockMetrics;
  comparison_totals: StockMetrics | null;
  categories: StockMember[];
  regions: StockMember[];
  products: StockMember[];
  alerts: StockAlert[];
  trend: StockCount[];
};

export type ReportQuery = DateRange & { compare: Comparison; region: string | null };

export type InventoryQuery = ReportQuery & { category: string | null };

export type SalesQuery = ReportQuery & { category: string | null; grain: Grain | null };
