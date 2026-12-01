/** Mirrors the response models in src/retailiq/api.py. Dates are ISO `YYYY-MM-DD` strings. */

export type Comparison = 'previous_year' | 'previous_period';

export type DateRange = { start: string; end: string };

export type Dataset = {
  first_date: string | null;
  last_date: string | null;
  regions: string[];
  last_loaded_at: string | null;
};

export type Metrics = {
  net_revenue: number;
  gross_profit: number;
  orders: number;
  gross_margin: number | null;
  average_order_value: number | null;
  return_rate: number | null;
};

export type TrendPoint = {
  period_start: string;
  is_partial: boolean;
  net_revenue: number;
  comparison_net_revenue: number | null;
};

export type StorePerformance = {
  store_code: string;
  store_name: string;
  region: string;
  store_type: string;
  totals: Metrics;
  comparison_totals: Metrics | null;
};

export type Overview = {
  period: DateRange;
  comparison_period: DateRange | null;
  granularity: 'day' | 'month';
  totals: Metrics;
  comparison_totals: Metrics | null;
  trend: TrendPoint[];
  stores: StorePerformance[];
};

export type OverviewQuery = DateRange & { compare: Comparison; region: string | null };
