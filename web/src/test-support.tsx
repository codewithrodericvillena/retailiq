/** Shared setup for page tests: sample figures and a render with the real providers. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router';

import type { ReportApi } from './api/api-client';
import type { Dataset, Metrics, Overview, Sales, SalesMember } from './api/api-types';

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

export function renderWithProviders(
  page: (api: ReportApi) => ReactNode,
  overrides: Partial<ReportApi> = {},
) {
  const api: ReportApi = {
    getDataset: async () => dataset,
    getOverview: async () => overview,
    getSales: async () => sales,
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
