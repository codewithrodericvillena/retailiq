import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ReportApi } from '../../api/api-client';
import { renderWithProviders, stores } from '../../test-support';
import { StoresPage } from './StoresPage';

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <StoresPage api={api} />, overrides);

const comparison = () => screen.findByRole('region', { name: 'Store comparison table' });

const storeNames = (table: HTMLElement) =>
  within(table)
    .getAllByRole('rowheader')
    .map((cell) => ['Northgate', 'Online', 'Pinecrest'].find((n) => cell.textContent?.includes(n)));

describe('StorePage', () => {
  it('shows revenue in pesos, the number of stores and the largest store', async () => {
    renderPage();

    const figures = await screen.findByRole('region', { name: 'Key figures' });

    expect(figures.textContent).toContain('₱4,000');
    expect(figures.textContent).toContain('Stores trading3');
    expect(figures.textContent).toContain('Largest store: Northgate');
    expect(figures.textContent).toContain('37.5%');
    expect(document.title).toBe('Store performance · RetailIQ');
  });

  it('ranks stores by revenue first, then by whichever column is chosen', async () => {
    renderPage();
    const table = await comparison();
    expect(storeNames(table)).toEqual(['Northgate', 'Online', 'Pinecrest']);

    fireEvent.click(within(table).getByRole('button', { name: /Margin/ }));
    fireEvent.click(within(await comparison()).getByRole('button', { name: 'Store' }));

    expect(window.location.search).toContain('sort=name');
    expect(storeNames(await comparison())).toEqual(['Pinecrest', 'Online', 'Northgate']);
  });

  it('compares physical stores with their peers and says when there are none', async () => {
    renderPage();

    const rows = within(await comparison()).getAllByRole('row').slice(1);

    expect(rows[0]?.textContent).toContain('Northgate');
    expect(rows[0]?.textContent).toMatch(/Up/); // revenue per day above the peer average
    expect(rows[1]?.textContent).toContain('No similar stores');
  });

  it('lists regions with their share of revenue', async () => {
    renderPage();

    const table = await screen.findByRole('region', { name: 'Regional performance table' });

    expect(within(table).getAllByRole('row')[1]?.textContent).toContain('65.0%');
  });

  it('draws one chart per store and offers the same values as a table', async () => {
    renderPage();
    await comparison();

    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['Northgate', 'Online', 'Pinecrest']);
    expect(screen.getByText(/Every chart uses the same scale/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));

    const table = await screen.findByRole('region', { name: 'Store revenue by period' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
  });

  it('keeps the two tables sorted independently and says how much online is excluded', async () => {
    renderPage();
    const employees = await screen.findByRole('region', { name: 'Employee sales table' });
    expect(screen.getByText(/38\.1% of net sales are recorded against an/)).toBeTruthy();

    fireEvent.click(within(employees).getByRole('button', { name: 'Orders' }));

    expect(window.location.search).toBe('?employee_sort=orders');
    fireEvent.click(within(await comparison()).getByRole('button', { name: 'Net revenue (₱)' }));
    expect(window.location.search).toContain('employee_sort=orders');
  });

  it('shows ten employees until the reader asks for all of them', async () => {
    const employees = Array.from({ length: 12 }, (_, n) => ({
      employee_code: `E${n}`, employee_name: `Person ${n}`, job_title: 'Sales Associate',
      store_code: 'S01', store_name: 'Northgate', orders: 10, units_sold: 20, net_sales: 100 - n,
      average_order_value: 10, units_per_order: 2, discount_rate: 0.02,
      comparison_net_sales: null,
    }));
    renderPage({ getStores: async () => ({ ...stores, employees }) });
    const rows = async () =>
      within(await screen.findByRole('region', { name: 'Employee sales table' }))
        .getAllByRole('rowheader').length;
    expect(await rows()).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 12 employees' }));

    expect(await rows()).toBe(12);
  });

  it('shows the empty state when no store traded', async () => {
    renderPage({ getStores: async () => ({ ...stores, stores: [] }) });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
  });
});
