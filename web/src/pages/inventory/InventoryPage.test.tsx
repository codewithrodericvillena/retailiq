import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ReportApi } from '../../api/api-client';
import { formatDate } from '../../lib/format-values';
import {
  inventory, renderWithProviders, stockAlert, stockMember,
} from '../../test-support';
import { InventoryPage } from './InventoryPage';

const reportSpy = () => vi.fn<ReportApi['getInventory']>(async () => inventory);

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <InventoryPage api={api} />, overrides);

const products = () => screen.findByRole('region', { name: 'Product stock table' });

const productNames = (table: HTMLElement) =>
  within(table)
    .getAllByRole('rowheader')
    .map((cell) => (cell.textContent?.includes('Hoodie') ? 'Hoodie' : 'Crackers'));

const lastQuery = (spy: ReturnType<typeof reportSpy>) => spy.mock.calls.at(-1)?.[0];

describe('InventoryPage', () => {
  it('shows stock value in pesos, the count it comes from and its comparison', async () => {
    renderPage();

    await products();

    const figures = screen.getByRole('region', { name: 'Key figures' });
    expect(figures.textContent).toContain('₱2,500');
    expect(figures.textContent).toContain('2 of 9');
    expect(figures.textContent).toContain('Up 25.0%');
    const scope = screen.getByText(/Stock as counted on/).textContent;
    expect(scope).toContain(formatDate('2026-11-30'));
    expect(scope).toContain(`Compared with the count on ${formatDate('2025-11-24')}`);
    expect(document.title).toBe('Inventory analytics · RetailIQ');
  });

  it('does not judge a change in stock value as good or bad, but does judge alerts', async () => {
    renderPage();
    await products();

    const figures = screen.getByRole('region', { name: 'Key figures' });
    const changes = [...figures.querySelectorAll('dd > span, p > span')]
      .filter((element) => /^(▲|▼)/.test(element.textContent ?? ''));
    expect(changes[0]?.className).toMatch(/unjudged/); // inventory value
    expect(changes.at(-1)?.className).toMatch(/worse/); // more items at the reorder point
  });

  it('lists the alerts in the order given, naming stock-outs', async () => {
    renderPage();

    const table = await screen.findByRole('region', { name: 'Stock alerts table' });

    const rows = within(table).getAllByRole('row').slice(1).map((row) => row.textContent);
    expect(rows[0]).toContain('Out of stock');
    expect(rows[1]).toContain('Below reorder point');
  });

  it('says so when nothing needs reordering', async () => {
    renderPage({ getInventory: async () => ({ ...inventory, alerts: [] }) });

    expect(await screen.findByText(/Nothing needs reordering/)).toBeTruthy();
  });

  it('sorts products by value first, then by whichever column is chosen', async () => {
    renderPage();
    const table = await products();
    expect(productNames(table)).toEqual(['Hoodie', 'Crackers']);

    fireEvent.click(within(table).getByRole('button', { name: 'Units on hand' }));

    expect(productNames(await products())).toEqual(['Crackers', 'Hoodie']);
    expect(window.location.search).toBe('?sort=units');
  });

  it('puts products that did not sell after every product that did when sorting by cover', async () => {
    const stuck = stockMember('Hoodie', 2000, 20);
    stuck.totals = { ...stuck.totals, units_sold: 0, weeks_of_cover: null };
    renderPage({ getInventory: async () => ({ ...inventory, products: [stuck, stockMember('Crackers', 500, 70)] }) });
    const table = await products();

    fireEvent.click(within(table).getByRole('button', { name: 'Weeks of cover' }));

    expect(productNames(await products())).toEqual(['Hoodie', 'Crackers']);
    expect(within(await products()).getByText('No sales')).toBeTruthy();
  });

  it('asks the server for the chosen category and keeps the measure in the address', async () => {
    const getInventory = reportSpy();
    renderPage({ getInventory });
    await products();

    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Grocery' } });
    await vi.waitFor(() => expect(lastQuery(getInventory)?.category).toBe('Grocery'));
    fireEvent.change(await screen.findByLabelText('Show'), { target: { value: 'units' } });

    await vi.waitFor(() => expect(window.location.search).toBe('?category=Grocery&measure=units'));
  });

  it('shows ten alerts until the reader asks for all of them', async () => {
    const alerts = Array.from({ length: 12 }, (_, n) => stockAlert(`Item ${n}`, 1));
    renderPage({ getInventory: async () => ({ ...inventory, alerts }) });
    const rows = async () =>
      within(await screen.findByRole('region', { name: 'Stock alerts table' }))
        .getAllByRole('rowheader').length;
    expect(await rows()).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 12 alerts' }));

    expect(await rows()).toBe(12);
  });

  it('explains a period that holds no weekly count', async () => {
    renderPage({
      getInventory: async () => ({
        ...inventory,
        as_of: '2026-11-23',
        period: { start: '2026-11-24', end: '2026-11-29' },
        trend: [],
      }),
    });

    expect(await screen.findByText(/falls inside the selected period/)).toBeTruthy();
    expect(screen.getByText(/Stock is from the latest earlier count/)).toBeTruthy();
  });

  it('shows the empty state when the data has no count yet', async () => {
    renderPage({ getInventory: async () => ({ ...inventory, as_of: null, products: [] }) });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
    expect(screen.getByText(/There is no stock count on or before/)).toBeTruthy();
  });
});
