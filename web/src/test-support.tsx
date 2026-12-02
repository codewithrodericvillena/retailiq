/** Shared setup for page tests: sample figures and a render with the real providers. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router';

import type { ReportApi } from './api/api-client';
import type {
  Customers, CustomerGroup, CustomerMetrics, Dataset, EmployeeSales, Finance, FinanceMetrics,
  Inventory, Metrics, Overview, Sales, SalesMember, StockAlert, StockMember,
  StockMetrics, Stores, StoreMember, StoreMetrics,
} from './api/api-types';

export const dataset: Dataset = {
  first_date: '2024-12-01',
  last_date: '2026-11-30',
  regions: ['North', 'South'],
  categories: ['Apparel', 'Grocery'],
  last_loaded_at: null,
};

const metrics = (netRevenue: number): Metrics => ({
  net_revenue: netRevenue,
  gross_profit: netRevenue / 4,
  orders: 40,
  gross_margin: 0.25,
  average_order_value: 50,
  return_rate: 0.02,
});

const store = (code: string, name: string, revenue: number) => ({
  store_code: code,
  store_name: name,
  region: 'North',
  store_type: 'Physical',
  totals: metrics(revenue),
  comparison_totals: metrics(1000),
});

const period = {
  period: { start: '2025-12-01', end: '2026-11-30' },
  comparison_period: { start: '2024-12-01', end: '2025-11-30' },
  granularity: 'month' as const,
  trend: [
    {
      period_start: '2025-12-01', is_partial: false,
      net_revenue: 2500, comparison_net_revenue: 2000,
    },
  ],
};

export const overview: Overview = {
  ...period,
  totals: metrics(2500),
  comparison_totals: metrics(2000),
  stores: [store('S01', 'Northgate', 1500), store('S02', 'Pinecrest', 1000)],
};

const salesTotals = (netRevenue: number, units: number) => ({
  gross_sales: netRevenue * 1.1,
  discounts: netRevenue * 0.05,
  refunds: netRevenue * 0.05,
  net_revenue: netRevenue,
  gross_profit: netRevenue / 4,
  units_sold: units,
  gross_margin: 0.25,
  discount_rate: 0.045,
  return_rate: 0.02,
});

export const member = (name: string, revenue: number, units: number): SalesMember => ({
  key: name,
  name,
  category: 'Apparel',
  totals: salesTotals(revenue, units),
  comparison_totals: salesTotals(revenue * 0.8, units),
});

export const sales: Sales = {
  ...period,
  totals: salesTotals(2500, 90),
  comparison_totals: salesTotals(2000, 80),
  categories: [member('Apparel', 2000, 40), member('Grocery', 500, 50)],
  regions: [member('North', 2500, 90)],
  // Hoodie earns the most; Crackers sell the most units.
  products: [member('Hoodie', 2000, 20), member('Crackers', 500, 70)],
};

const stockTotals = (value: number, units: number, below: number): StockMetrics => ({
  items: 9,
  units_on_hand: units,
  inventory_value: value,
  items_below_reorder: below,
  items_out_of_stock: 0,
  units_sold: 80,
  weeks_of_cover: units / 10,
});

export const stockMember = (name: string, value: number, units: number): StockMember => ({
  key: name,
  name,
  category: 'Apparel',
  totals: stockTotals(value, units, 1),
  comparison_totals: stockTotals(value * 0.8, units, 2),
});

export const stockAlert = (product: string, onHand: number): StockAlert => ({
  store_code: 'S01',
  store_name: 'Northgate',
  region: 'North',
  product_code: product,
  product_name: product,
  category: 'Apparel',
  quantity_on_hand: onHand,
  reorder_point: 5,
  is_out_of_stock: onHand === 0,
  units_sold: 20,
  weeks_of_cover: onHand / 2.5,
});

export const inventory: Inventory = {
  period: period.period,
  comparison_period: period.comparison_period,
  as_of: '2026-11-30',
  comparison_as_of: '2025-11-24',
  cover_weeks: 8,
  totals: stockTotals(2500, 90, 2),
  comparison_totals: stockTotals(2000, 100, 1),
  categories: [stockMember('Apparel', 2000, 40), stockMember('Grocery', 500, 50)],
  regions: [stockMember('North', 2500, 90)],
  // Hoodie holds the most value; Crackers hold the most units.
  products: [stockMember('Hoodie', 2000, 20), stockMember('Crackers', 500, 70)],
  alerts: [stockAlert('Hoodie', 0), stockAlert('Crackers', 4)],
  trend: [
    {
      snapshot_date: '2026-11-23', inventory_value: 2400, units_on_hand: 88,
      items_below_reorder: 3,
    },
    {
      snapshot_date: '2026-11-30', inventory_value: 2500, units_on_hand: 90,
      items_below_reorder: 2,
    },
  ],
};

const customerMetrics = (active: number, newCustomers: number, revenue: number): CustomerMetrics => ({
  active_customers: active,
  new_customers: newCustomers,
  returning_customers: active - newCustomers,
  repeat_customers: Math.round(active * 0.9),
  orders: active * 4,
  units_sold: active * 9,
  net_sales: revenue * 1.05,
  net_revenue: revenue,
  orders_per_customer: 4,
  average_order_value: revenue / (active * 4),
  repeat_rate: 0.9,
  revenue_per_customer: revenue / active,
});

const customerGroup = (key: string, active: number, newCustomers: number, revenue: number): CustomerGroup => ({
  key,
  totals: customerMetrics(active, newCustomers, revenue),
  comparison_totals: customerMetrics(active - 5, newCustomers, revenue * 0.8),
});

export const customers: Customers = {
  period: period.period,
  comparison_period: period.comparison_period,
  granularity: 'month',
  totals: customerMetrics(100, 20, 10000),
  comparison_totals: customerMetrics(80, 16, 8000),
  groups: [customerGroup('new', 20, 20, 1500), customerGroup('returning', 80, 0, 8500)],
  frequency: [
    customerGroup('1 order', 10, 0, 500),
    customerGroup('2 orders', 20, 0, 1500),
    customerGroup('3 to 4 orders', 30, 0, 3000),
    customerGroup('5 or more orders', 40, 0, 5000),
  ],
  segments: [
    {
      segment: 'Champions', customers: 30, net_revenue_12m: 6000, average_lifetime_value: 400,
      average_recency_days: 5, average_orders_12m: 12,
    },
    {
      segment: 'Hibernating', customers: 70, net_revenue_12m: 4000, average_lifetime_value: 90,
      average_recency_days: 140, average_orders_12m: 1.5,
    },
  ],
  top_customers: [
    {
      customer_code: 'C00001', customer_name: 'Ada Reyes', region: 'North', orders: 30,
      net_revenue: 900, average_order_value: 30, last_order: '2026-11-28', lifetime_value: 2400,
      segment: 'Champions',
    },
    {
      customer_code: 'C00002', customer_name: 'Ben Cruz', region: 'South', orders: 12,
      net_revenue: 700, average_order_value: 58.3, last_order: '2026-10-02', lifetime_value: 1100,
      segment: 'Loyal',
    },
  ],
  identified_orders: 400,
  all_orders: 800,
  trend: [
    {
      period_start: '2025-12-01', is_partial: false, active_customers: 60, new_customers: 8,
      comparison_active_customers: 50, comparison_new_customers: 6,
    },
  ],
};

const storeMetrics = (revenue: number, days: number): StoreMetrics => ({
  stores_trading: 1,
  trading_days: days,
  net_revenue: revenue,
  gross_profit: revenue / 3,
  gross_sales: revenue * 1.1,
  discounts: revenue * 0.02,
  net_sales: revenue * 1.05,
  orders: 40,
  gross_margin: 0.33,
  average_order_value: revenue / 40,
  discount_rate: 0.02,
  return_rate: 0.04,
  revenue_per_day: revenue / days,
  revenue_per_store: revenue,
});

const storeMember = (
  key: string, name: string, type: string, revenue: number, peers: number,
): StoreMember => ({
  key,
  store_name: name,
  region: type === 'Online' ? 'Online' : 'North',
  store_type: type,
  revenue_share: revenue / 4000,
  peer_revenue_per_day: type === 'Online' ? revenue / 365 : 2000 / 365,
  peer_gross_margin: 0.33,
  peer_count: peers,
  totals: storeMetrics(revenue, 365),
  comparison_totals: storeMetrics(revenue * 0.8, 365),
});

const employee = (code: string, name: string, sales: number): EmployeeSales => ({
  employee_code: code,
  employee_name: name,
  job_title: 'Sales Associate',
  store_code: 'S01',
  store_name: 'Northgate',
  orders: 50,
  units_sold: 120,
  net_sales: sales,
  average_order_value: sales / 50,
  units_per_order: 2.4,
  discount_rate: 0.02,
  comparison_net_sales: sales * 0.9,
});

export const stores: Stores = {
  period: period.period,
  comparison_period: period.comparison_period,
  granularity: 'month',
  totals: { ...storeMetrics(4000, 365), stores_trading: 3 },
  comparison_totals: { ...storeMetrics(3200, 365), stores_trading: 3 },
  // Northgate earns the most; Pinecrest sells the most per day among similar stores.
  stores: [
    storeMember('S01', 'Northgate', 'Physical', 1500, 2),
    storeMember('ONLINE', 'Online', 'Online', 1400, 1),
    storeMember('S02', 'Pinecrest', 'Physical', 1100, 2),
  ],
  regions: [
    {
      key: 'North', revenue_share: 0.65,
      totals: { stores_trading: 2, net_revenue: 2600, gross_profit: 860, net_sales: 2700,
        orders: 80, gross_margin: 0.33, revenue_per_store: 1300, return_rate: 0.04 },
      comparison_totals: null,
    },
    {
      key: 'Online', revenue_share: 0.35,
      totals: { stores_trading: 1, net_revenue: 1400, gross_profit: 460, net_sales: 1450,
        orders: 40, gross_margin: 0.33, revenue_per_store: 1400, return_rate: 0.04 },
      comparison_totals: null,
    },
  ],
  employees: [employee('E1', 'Ada Reyes', 900), employee('E2', 'Ben Cruz', 700)],
  employee_net_sales: 1600,
  all_net_sales: 4200,
  trend: [
    { store_code: 'S01', period_start: '2025-12-01', is_partial: false,
      net_revenue: 120, comparison_net_revenue: 100 },
    { store_code: 'ONLINE', period_start: '2025-12-01', is_partial: false,
      net_revenue: 110, comparison_net_revenue: 90 },
    { store_code: 'S02', period_start: '2025-12-01', is_partial: false,
      net_revenue: 90, comparison_net_revenue: 80 },
  ],
};

const financeMetrics = (gross: number): FinanceMetrics => ({
  gross_sales: gross,
  discounts: gross * 0.02,
  net_sales: gross * 0.98,
  refunds: gross * 0.04,
  net_revenue: gross * 0.94,
  cost_of_goods_sold: gross * 0.63,
  gross_profit: gross * 0.31,
  gross_margin: 0.33,
  discount_rate: 0.02,
  refund_rate: 0.0408,
});

export const finance: Finance = {
  period: period.period,
  comparison_period: period.comparison_period,
  granularity: 'month',
  totals: financeMetrics(10000),
  comparison_totals: financeMetrics(8000),
  categories: [
    { key: 'Apparel', totals: financeMetrics(6000), comparison_totals: financeMetrics(4800) },
    { key: 'Grocery', totals: financeMetrics(4000), comparison_totals: null },
  ],
  regions: [
    { key: 'North', totals: financeMetrics(10000), comparison_totals: financeMetrics(8000) },
  ],
  refund_reasons: [
    {
      key: 'Wrong item',
      totals: { returns: 20, units_returned: 25, refunds: 250 },
      comparison_totals: { returns: 15, units_returned: 18, refunds: 200 },
    },
    {
      key: 'Defective',
      totals: { returns: 10, units_returned: 12, refunds: 150 },
      comparison_totals: null,
    },
  ],
  payment_methods: [
    {
      key: 'Cash',
      totals: { payments: 60, amount: 6000, average_payment: 100, share: 0.612 },
      comparison_totals: null,
    },
    {
      key: 'E-Wallet',
      totals: { payments: 38, amount: 3800, average_payment: 100, share: 0.388 },
      comparison_totals: null,
    },
  ],
  payments_total: { payments: 98, amount: 9800, average_payment: 100, share: null },
  comparison_payments_total: null,
  trend: [
    {
      period_start: '2025-12-01', is_partial: false, net_revenue: 940, gross_profit: 310,
      cost_of_goods_sold: 630, discounts: 20, refunds: 40, gross_margin: 0.33,
      comparison_net_revenue: 800, comparison_gross_profit: 260, comparison_cost_of_goods_sold: 540,
      comparison_discounts: 16, comparison_refunds: 30, comparison_gross_margin: 0.325,
    },
  ],
};

export function renderWithProviders(
  page: (api: ReportApi) => ReactNode,
  overrides: Partial<ReportApi> = {},
) {
  const api: ReportApi = {
    getDataset: async () => dataset,
    getOverview: async () => overview,
    getSales: async () => sales,
    getInventory: async () => inventory,
    getCustomers: async () => customers,
    getStores: async () => stores,
    getFinance: async () => finance,
    ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>{page(api)}</BrowserRouter>
    </QueryClientProvider>,
  );
  return client;
}
