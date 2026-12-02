import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { renderWithProviders } from './test-support';

describe('App', () => {
  it('leaves focus alone on the first load', async () => {
    renderWithProviders((api) => <App api={api} />);

    await screen.findByRole('heading', { level: 1, name: 'Executive overview' });

    expect(document.activeElement).toBe(document.body);
  });

  it('moves focus to the new page heading when the reader changes page', async () => {
    renderWithProviders((api) => <App api={api} />);
    await screen.findByRole('heading', { level: 1, name: 'Executive overview' });

    fireEvent.click(screen.getByRole('link', { name: 'Finance' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Financial analytics' });
    expect(document.activeElement).toBe(heading);
  });

  it('offers every page in the menu and says when an address has no page', async () => {
    window.history.replaceState(null, '', '/nowhere');
    renderWithProviders((api) => <App api={api} />);

    expect(await screen.findByText('There is no page at this address')).toBeTruthy();
    const names = screen.getAllByRole('link').map((link) => link.textContent);
    expect(names).toEqual(expect.arrayContaining([
      'Overview', 'Sales', 'Stores', 'Customers', 'Inventory', 'Finance']));
  });
});
