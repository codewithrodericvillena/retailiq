import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, type ReportApi } from '../../api/api-client';
import { dataset, overview, renderWithProviders } from '../../test-support';
import { OverviewPage } from './OverviewPage';

const reportSpy = () => vi.fn<ReportApi['getOverview']>(async () => overview);

const renderPage = (overrides: Partial<ReportApi> = {}) =>
  renderWithProviders((api) => <OverviewPage api={api} />, overrides);

const keyFigures = () => screen.findByRole('region', { name: 'Key figures' });

describe('OverviewPage', () => {
  it('announces loading before any data arrives', () => {
    renderPage({ getDataset: () => new Promise<never>(() => {}) });

    expect(screen.getByRole('status').textContent).toContain('Loading');
  });

  it('shows revenue in pesos, its growth and the stores in ranked order', async () => {
    renderPage();

    const summary = await keyFigures();
    expect(summary.textContent).toContain('₱2,500');
    expect(summary.textContent).toContain('Up 25.0%');

    const table = within(screen.getByRole('region', { name: 'Store comparison' }));
    const rows = table.getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Northgate'),
      expect.stringContaining('Pinecrest'),
    ]);
    expect(document.title).toBe('Executive overview · RetailIQ');
  });

  it('asks for the last twelve months by default and refilters by region', async () => {
    const getOverview = reportSpy();
    renderPage({ getOverview });
    await keyFigures();

    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'South' } });

    await vi.waitFor(() => expect(getOverview).toHaveBeenCalledTimes(2));
    expect(getOverview.mock.calls.map(([query]) => query)).toEqual([
      { start: '2025-12-01', end: '2026-11-30', region: null, compare: 'previous_year' },
      { start: '2025-12-01', end: '2026-11-30', region: 'South', compare: 'previous_year' },
    ]);
    expect(window.location.search).toBe('?region=South');
  });

  it('offers to reset only after a filter has changed', async () => {
    renderPage();
    await keyFigures();
    expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'South' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Reset filters' }));

    expect(window.location.search).toBe('');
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

    expect(await keyFigures()).toBeTruthy();
  });

  it('keeps the figures on screen when a refresh fails', async () => {
    const getOverview = vi
      .fn<ReportApi['getOverview']>()
      .mockResolvedValueOnce(overview)
      .mockRejectedValue(new ApiError('The warehouse database is unavailable.', 503));
    const client = renderPage({ getOverview });
    await keyFigures();

    await act(() => client.refetchQueries());

    expect(await screen.findByText('These figures could not be refreshed')).toBeTruthy();
    expect((await keyFigures()).textContent).toContain('₱2,500');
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

    fireEvent.click(await screen.findByRole('button', { name: 'Show table' }));

    const values = screen.getByRole('region', { name: 'Revenue values' });
    expect(values.textContent).toContain('Dec 2025');
    expect(values.textContent).toContain('2,000');
    expect(screen.getByRole('button', { name: 'Show chart' })).toBeTruthy();
  });
});
