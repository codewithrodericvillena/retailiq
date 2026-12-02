import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ReportApi } from '../../api/api-client';
import { finance, renderWithProviders } from '../../test-support';
import { FinancePage } from './FinancePage';

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <FinancePage api={api} />, overrides);

const statement = () => screen.findByRole('region', { name: 'Income statement table' });

const rowsOf = (table: HTMLElement) =>
  within(table).getAllByRole('row').slice(1).map((row) => row.textContent ?? '');

describe('FinancePage', () => {
  it('leads with gross profit in pesos and its growth', async () => {
    renderPage();

    const figures = await screen.findByRole('region', { name: 'Key figures' });

    expect(figures.textContent).toContain('₱3,100');
    expect(figures.textContent).toContain('Up 25.0%');
    expect(figures.textContent).toContain('Net revenue');
    expect(document.title).toBe('Financial analytics · RetailIQ');
  });

  it('lays the income statement out from gross sales down to gross profit', async () => {
    renderPage();

    const rows = rowsOf(await statement());

    expect(rows).toHaveLength(7);
    expect(rows[0]).toContain('Gross sales');
    expect(rows[6]).toContain('Gross profit');
    expect(rows[6]).toContain('31.0%'); // of gross sales
    expect(rows[0]).toContain('10,000');
    expect(rows[0]).toContain('8,000'); // the earlier period
  });

  it('shows the profit of each category and region', async () => {
    renderPage();

    const categories = await screen.findByRole('region', { name: 'Category profitability table' });

    expect(rowsOf(categories)[0]).toContain('Apparel');
    expect(screen.getByRole('region', { name: 'Region profitability table' })).toBeTruthy();
  });

  it('lists refunds by reason with their share of all refunds', async () => {
    renderPage();

    const table = await screen.findByRole('region', { name: 'Refunds by reason table' });

    expect(rowsOf(table)[0]).toContain('Wrong item');
    expect(rowsOf(table)[0]).toContain('62.5%'); // 250 of 400
  });

  it('says payments match net sales, or states the difference', async () => {
    renderPage();
    expect(await screen.findByText(/every sale has been paid for/)).toBeTruthy();
  });

  it('states a difference when payments do not equal net sales', async () => {
    renderPage({
      getFinance: async () => ({
        ...finance,
        payments_total: { payments: 98, amount: 9700, average_payment: 99, share: null },
      }),
    });

    expect(await screen.findByText(/a difference of/)).toBeTruthy();
  });

  it('switches the chart measure and keeps it in the address', async () => {
    renderPage();
    await statement();

    fireEvent.change(await screen.findByLabelText('Show'), { target: { value: 'margin' } });

    expect(window.location.search).toBe('?measure=margin');
    expect(await screen.findByRole('heading', { name: 'Gross margin by month' })).toBeTruthy();
  });

  it('shows the empty state when nothing was sold', async () => {
    renderPage({
      getFinance: async () => ({
        ...finance,
        totals: { ...finance.totals, gross_sales: 0, refunds: 0 },
      }),
    });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
  });
});
