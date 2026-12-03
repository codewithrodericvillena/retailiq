import { useEffect, useRef } from 'react';
import { NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router';

import type { ReportApi } from './api/api-client';
import { useDataset } from './api/useReportQueries';
import styles from './App.module.css';
import { IS_DEMO } from './lib/build-mode';
import { formatDate, formatTimestamp } from './lib/format-values';
import { CustomersPage } from './pages/customers/CustomersPage';
import { FinancePage } from './pages/finance/FinancePage';
import { InventoryPage } from './pages/inventory/InventoryPage';
import { OverviewPage } from './pages/overview/OverviewPage';
import { SalesPage } from './pages/sales/SalesPage';
import { StoresPage } from './pages/stores/StoresPage';
import { sharedSearch } from './pages/useReportFilters';
import { ErrorBoundary, StatusMessage } from './ui';

const PAGES = [
  { path: '/', name: 'Overview', Page: OverviewPage },
  { path: '/sales', name: 'Sales', Page: SalesPage },
  { path: '/stores', name: 'Stores', Page: StoresPage },
  { path: '/customers', name: 'Customers', Page: CustomersPage },
  { path: '/inventory', name: 'Inventory', Page: InventoryPage },
  { path: '/finance', name: 'Finance', Page: FinancePage },
];

export function App({ api }: { api: ReportApi }) {
  const { data: dataset } = useDataset(api);
  const [parameters] = useSearchParams();
  const { pathname } = useLocation();
  const search = sharedSearch(parameters);
  const content = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);

  // A new page is announced by moving focus to its heading, so keyboard and screen reader users
  // learn the page changed. The first load keeps focus where the browser put it.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    content.current?.querySelector('h1')?.focus();
  }, [pathname]);

  return (
    <>
      <a className={styles.skip} href="#content">Skip to the report</a>
      <header className={styles.header}>
        <div className={styles.bar}>
          <NavLink to={{ pathname: '/', search }} className={styles.brand}>
            <img
              src={`${import.meta.env.BASE_URL}retailiq-wordmark.png`}
              alt="RetailIQ home"
              width={149}
              height={28}
            />
          </NavLink>
          <nav aria-label="Main" className={styles.nav}>
            {PAGES.map(({ path, name }) => (
              <NavLink key={path} to={{ pathname: path, search }} end className={styles.navLink}>
                {name}
              </NavLink>
            ))}
          </nav>
          {dataset?.last_date && (
            <p className={styles.freshness}>
              Data through <strong>{formatDate(dataset.last_date)}</strong>
              {dataset.last_loaded_at && ` · loaded ${formatTimestamp(dataset.last_loaded_at)}`}
              {IS_DEMO && ' · saved demo'}
            </p>
          )}
        </div>
      </header>
      <main id="content" className={styles.content} ref={content}>
        {/* A new page gets a fresh boundary, so one failure does not follow the reader. */}
        <ErrorBoundary key={pathname}>
          <Routes>
            {PAGES.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page api={api} />} />
            ))}
            <Route
              path="*"
              element={
                <StatusMessage title="There is no page at this address">
                  Choose a page from the menu above.
                </StatusMessage>
              }
            />
          </Routes>
        </ErrorBoundary>
      </main>
    </>
  );
}
