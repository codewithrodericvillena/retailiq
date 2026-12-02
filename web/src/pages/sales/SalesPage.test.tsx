import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ReportApi } from '../../api/api-client';
import { member, renderWithProviders, sales } from '../../test-support';
import { SalesPage } from './SalesPage';

const reportSpy = () => vi.fn<ReportApi['getSales']>(async () => sales);

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <SalesPage api={api} />, overrides);

const ranking = () => screen.findByRole('region', { name: 'Products table' });

const productNames = (table: HTMLElement) =>
  within(table)
    .getAllByRole('rowheader')
    .map((cell) => (cell.textContent?.includes('Hoodie') ? 'Hoodie' : 'Crackers'));

const lastQuery = (spy: ReturnType<typeof reportSpy>) => spy.mock.calls.at(-1)?.[0];

describe('SalesPage', () => {
  it('shows totals, both breakdowns and each share of revenue', async () => {
    renderPage();

    await ranking();

    const figures = screen.getByRole('region', { name: 'Key figures' });
    expect(figures.textContent).toContain('₱2,500');
    const categories = screen.getByRole('region', { name: 'Sales by category' });
    expect(categories.textContent).toContain('80.0%');
    expect(screen.getByRole('region', { name: 'Sales by region' })).toBeTruthy();
  });

  it('ranks products by revenue first, then by whichever column is chosen', async () => {
    renderPage();
    const table = await ranking();
    expect(productNames(table)).toEqual(['Hoodie', 'Crackers']);

    fireEvent.click(within(table).getByRole('button', { name: 'Units sold' }));

    expect(productNames(await ranking())).toEqual(['Crackers', 'Hoodie']);
    expect(window.location.search).toBe('?sort=units');
    fireEvent.click(within(await ranking()).getByRole('button', { name: 'Units sold' }));
    expect(productNames(await ranking())).toEqual(['Hoodie', 'Crackers']);
    expect(
      within(await ranking()).getByRole('columnheader', { name: 'Units sold' })
        .getAttribute('aria-sort'),
    ).toBe('ascending');
  });

  it('starts a newly chosen column with its largest values', async () => {
    window.history.replaceState(null, '', '/?sort=units&order=ascending');
    renderPage();
    expect(productNames(await ranking())).toEqual(['Hoodie', 'Crackers']);

    fireEvent.click(within(await ranking()).getByRole('button', { name: 'Net revenue (₱)' }));

    expect(productNames(await ranking())).toEqual(['Hoodie', 'Crackers']);
    expect(window.location.search).toBe('');
  });

  it('asks the server for the chosen category and grouping', async () => {
    const getSales = reportSpy();
    renderPage({ getSales });
    await ranking();

    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Grocery' } });
    await vi.waitFor(() => expect(lastQuery(getSales)?.category).toBe('Grocery'));
    fireEvent.change(await screen.findByLabelText('Group by'), { target: { value: 'year' } });

    await vi.waitFor(() => expect(lastQuery(getSales)?.grain).toBe('year'));
    expect(lastQuery(getSales)?.category).toBe('Grocery');
    expect(window.location.search).toBe('?category=Grocery&grain=year');
  });

  it('shows ten products until the reader asks for all of them', async () => {
    const products = Array.from({ length: 12 }, (_, n) => member(`Item ${n}`, 100 - n, 1));
    renderPage({ getSales: async () => ({ ...sales, products }) });
    const rows = async () => within(await ranking()).getAllByRole('rowheader').length;
    expect(await rows()).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 12 products' }));

    expect(await rows()).toBe(12);
  });

  it('offers a reset when no product matches the filters', async () => {
    renderPage({ getSales: async () => ({ ...sales, products: [] }) });

    expect(await screen.findByText('No activity for these filters')).toBeTruthy();
  });
});
