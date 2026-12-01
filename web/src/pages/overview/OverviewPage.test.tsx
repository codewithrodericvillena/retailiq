import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, type ReportApi } from '../../api/api-client';
import type { Dataset, Metrics, Overview } from '../../api/api-types';
import { OverviewPage } from './OverviewPage';

const dataset: Dataset = {
  first_date: '2024-12-01',
  last_date: '2026-11-30',
  regions: ['North', 'South'],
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

const overview: Overview = {
  period: { start: '2025-12-01', end: '2026-11-30' },
  comparison_period: { start: '2024-12-01', end: '2025-11-30' },
  granularity: 'month',
  totals: metrics(2500),
  comparison_totals: metrics(2000),
  trend: [
    {
      period_start: '2025-12-01', is_partial: false,
      net_revenue: 2500, comparison_net_revenue: 2000,
    },
  ],
  stores: [store('S01', 'Northgate', 1500), store('S02', 'Pinecrest', 1000)],
};

const reportSpy = () => vi.fn<ReportApi['getOverview']>(async () => overview);

function renderPage(overrides: Partial<ReportApi> = {}) {
  const api: ReportApi = {
    getDataset: async () => dataset,
    getOverview: async () => overview,
    ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OverviewPage api={api} />
    </QueryClientProvider>,
  );
}

describe('OverviewPage', () => {
  it('announces loading before any data arrives', () => {
    renderPage({ getDataset: () => new Promise<never>(() => {}) });

    expect(screen.getByRole('status').textContent).toContain('Loading');
  });

  it('shows revenue, its growth and the stores in ranked order', async () => {
    renderPage();

    const summary = await screen.findByRole('region', { name: 'Key figures' });
    expect(summary.textContent).toContain('$2,500');
    expect(summary.textContent).toContain('Up 25.0%');

    const table = within(screen.getByRole('region', { name: 'Store comparison' }));
    const rows = table.getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Northgate'),
      expect.stringContaining('Pinecrest'),
    ]);
  });

  it('asks for the last twelve months by default and refilters by region', async () => {
    const getOverview = reportSpy();
    renderPage({ getOverview });
    await screen.findByRole('region', { name: 'Key figures' });

    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'South' } });

    await vi.waitFor(() => expect(getOverview).toHaveBeenCalledTimes(2));
    expect(getOverview.mock.calls.map(([query]) => query)).toEqual([
      { start: '2025-12-01', end: '2026-11-30', region: null, compare: 'previous_year' },
      { start: '2025-12-01', end: '2026-11-30', region: 'South', compare: 'previous_year' },
    ]);
    expect(window.location.search).toBe('?region=South');
  });

  it('does not request a report for impossible dates', async () => {
    window.history.replaceState(null, '', '/?period=custom&start=2026-05-01&end=2026-04-01');
    const getOverview = reportSpy();
    renderPage({ getOverview });

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toContain('before the start');
    expect(getOverview).not.toHaveBeenCalled();
  });

  it('shows the server message and retries on request', async () => {
    const getOverview = vi
      .fn<ReportApi['getOverview']>()
      .mockRejectedValueOnce(new ApiError('The warehouse database is unavailable.', 503))
      .mockResolvedValue(overview);
    renderPage({ getOverview });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('database is unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('region', { name: 'Key figures' })).toBeTruthy();
  });

  it('explains an empty warehouse', async () => {
    renderPage({
      getDataset: async () => ({ ...dataset, first_date: null, last_date: null, regions: [] }),
    });

    expect(await screen.findByText('No data has been loaded yet')).toBeTruthy();
  });

  it('offers a reset when the filters match nothing', async () => {
    renderPage({ getOverview: async () => ({ ...overview, stores: [] }) });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeTruthy();
  });

  it('offers the chart values as a table', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Show as table' }));

    const values = screen.getByRole('region', { name: 'Revenue values' });
    expect(values.textContent).toContain('Dec 2025');
    expect(values.textContent).toContain('$2,000');
  });
});
