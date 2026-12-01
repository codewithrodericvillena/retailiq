import type { ReportApi } from './api/api-client';
import { useDataset } from './api/useReportQueries';
import styles from './App.module.css';
import { formatDate, formatTimestamp } from './lib/format-values';
import { OverviewPage } from './pages/overview/OverviewPage';
import { ErrorBoundary } from './ui';

export function App({ api }: { api: ReportApi }) {
  const { data: dataset } = useDataset(api);

  return (
    <>
      <a className={styles.skip} href="#content">Skip to the report</a>
      <header className={styles.header}>
        <div className={styles.bar}>
          <a href="/" className={styles.brand}>
            <img src="/retailiq-wordmark.png" alt="RetailIQ home" width={149} height={28} />
          </a>
          <nav aria-label="Main">
            <a href="/" className={styles.navLink} aria-current="page">Overview</a>
          </nav>
          {dataset?.last_date && (
            <p className={styles.freshness}>
              Data through <strong>{formatDate(dataset.last_date)}</strong>
              {dataset.last_loaded_at && ` · loaded ${formatTimestamp(dataset.last_loaded_at)}`}
            </p>
          )}
        </div>
      </header>
      <main id="content" className={styles.content}>
        <ErrorBoundary>
          <OverviewPage api={api} />
        </ErrorBoundary>
      </main>
    </>
  );
}
