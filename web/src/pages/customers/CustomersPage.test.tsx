import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ReportApi } from '../../api/api-client';
import { customers, renderWithProviders } from '../../test-support';
import { CustomersPage } from './CustomersPage';

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <CustomersPage api={api} />, overrides);

const figures = () => screen.findByRole('region', { name: 'Key figures' });

const rowsOf = (table: HTMLElement) =>
  within(table).getAllByRole('row').slice(1).map((row) => row.textContent ?? '');

describe('CustomersPage', () => {
  it('shows active customers, their growth and how many orders name a customer', async () => {
    renderPage();

    const summary = await figures();

    expect(summary.textContent).toContain('100');
    expect(summary.textContent).toContain('Up 25.0%');
    expect(summary.textContent).toContain('New customers20');
    expect(screen.getByText(/50\.0% of orders in this period have a customer attached/))
      .toBeTruthy();
    expect(document.title).toBe('Customer analytics · RetailIQ');
  });

  it('lists segments in the order given with their share of customers', async () => {
    renderPage();

    const table = await screen.findByRole('region', { name: 'Customer segments table' });

    const rows = rowsOf(table);
    expect(rows[0]).toContain('Champions');
    expect(rows[0]).toContain('30.0%');
    expect(rows[1]).toContain('Hibernating');
  });

  it('splits customers into new and returning and by number of orders', async () => {
    renderPage();

    const groups = await screen.findByRole('region', { name: 'New and returning customers table' });
    const frequency = screen.getByRole('region', { name: 'Order frequency table' });

    expect(rowsOf(groups).map((row) => row.slice(0, 8))).toEqual(['New cust', 'Returnin']);
    expect(rowsOf(frequency)).toHaveLength(4);
    expect(rowsOf(frequency)[3]).toContain('5 or more orders');
  });

  it('ranks the top customers without showing email addresses', async () => {
    renderPage();

    const table = await screen.findByRole('region', { name: 'Top customers table' });

    expect(rowsOf(table)[0]).toContain('Ada Reyes');
    expect(table.textContent).not.toMatch(/@/);
  });

  it('shows ten top customers until the reader asks for more', async () => {
    const many = Array.from({ length: 12 }, (_, n) => ({
      customer_code: `C${n}`, customer_name: `Customer ${n}`, region: 'North', orders: 5,
      net_revenue: 100 - n, average_order_value: 20, last_order: '2026-11-01',
      lifetime_value: 500, segment: 'Loyal',
    }));
    renderPage({ getCustomers: async () => ({ ...customers, top_customers: many }) });
    const rows = async () =>
      within(await screen.findByRole('region', { name: 'Top customers table' }))
        .getAllByRole('rowheader').length;
    expect(await rows()).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: 'Show top 12' }));

    expect(await rows()).toBe(12);
  });

  it('keeps the chosen measure in the address and asks the server for the shared filters', async () => {
    const getCustomers = vi.fn<ReportApi['getCustomers']>(async () => customers);
    renderPage({ getCustomers });
    await figures();

    fireEvent.change(await screen.findByLabelText('Show'), { target: { value: 'new' } });

    await vi.waitFor(() => expect(window.location.search).toBe('?measure=new'));
    expect(getCustomers.mock.calls[0]?.[0]).toMatchObject({ compare: 'previous_year' });
    expect(await screen.findByRole('heading', { name: 'New customers by month' })).toBeTruthy();
  });

  it('shows the empty state when no customer ordered', async () => {
    renderPage({
      getCustomers: async () => ({
        ...customers,
        totals: { ...customers.totals, active_customers: 0 },
      }),
    });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
    expect(screen.getByText(/No customer placed an order between/)).toBeTruthy();
  });
});
