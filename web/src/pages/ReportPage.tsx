/** What every report page shares: filters, loading, empty and error states. */
import type { ReactNode } from 'react';

import type { ReportApi } from '../api/api-client';
import type { Dataset, DateRange, ReportQuery } from '../api/api-types';
import { useDataset, useReport } from '../api/useReportQueries';
import { FilterBar } from '../domain';
import { formatDateRange } from '../lib/format-values';
import { presetRange, rangeProblem } from '../lib/report-periods';
import { Button, LoadingPlaceholder, StatusMessage } from '../ui';
import styles from './ReportPage.module.css';
import { useReportFilters } from './useReportFilters';

type LoadedReport = { period: DateRange; comparison_period: DateRange | null };

export type ReportContext = {
  /** For example "Previous year". */
  comparisonLabel: string;
};

type ReportPageProps<Report extends LoadedReport> = {
  api: ReportApi;
  title: string;
  /** Values besides the shared filters that the loader depends on. */
  extraKey?: readonly unknown[];
  load: (query: ReportQuery, signal: AbortSignal) => Promise<Report>;
  isEmpty: (report: Report) => boolean;
  /** Replaces the sentence under "No activity for these filters". */
  emptyDescription?: (report: Report) => string;
  /** Replaces the line that states which dates the report covers. */
  scope?: (report: Report) => string;
  /** Added to the end of the scope line. */
  scopeNote?: (report: Report) => string;
  /** Filters that only this page offers. */
  extraFilters?: (dataset: Dataset) => ReactNode;
  children: (report: Report, context: ReportContext) => ReactNode;
};

export function ReportPage<Report extends LoadedReport>(properties: ReportPageProps<Report>) {
  const { api, title } = properties;
  const dataset = useDataset(api);

  return (
    <div className={styles.page}>
      <title>{`${title} · RetailIQ`}</title>
      <h1 className={styles.heading} tabIndex={-1}>{title}</h1>
      {dataset.data ? (
        <FilteredReport {...properties} dataset={dataset.data} />
      ) : dataset.isError ? (
        <LoadError error={dataset.error} onRetry={() => void dataset.refetch()} />
      ) : (
        <LoadingPlaceholder label="Loading the warehouse summary…" />
      )}
    </div>
  );
}

function FilteredReport<Report extends LoadedReport>({
  dataset, title, extraKey = [], load, isEmpty, emptyDescription, scope, scopeNote, extraFilters,
  children,
}: ReportPageProps<Report> & { dataset: Dataset }) {
  const { filters, updateFilters, resetFilters, isFiltered } = useReportFilters();
  const { first_date: first, last_date: last, regions } = dataset;
  const available = first && last ? { start: first, end: last } : null;
  const range = !available
    ? null
    : filters.preset === 'custom'
      ? { start: filters.customStart, end: filters.customEnd }
      : presetRange(filters.preset, available);
  const problem = range && available ? rangeProblem(range, available) : null;
  // A region from an old link may no longer exist.
  const region = filters.region && regions.includes(filters.region) ? filters.region : null;
  const query = range && !problem ? { ...range, region, compare: filters.compare } : null;
  const report = useReport(
    [title, query, ...extraKey],
    query && ((signal) => load(query, signal)),
  );

  if (!available || !range) {
    return (
      <StatusMessage title="No data has been loaded yet">
        Run the <code>ingest</code> and <code>transform</code> commands, then reload this page.
      </StatusMessage>
    );
  }

  const comparisonLabel =
    filters.compare === 'previous_year' ? 'Previous year' : 'Previous period';
  const retry = () => void report.refetch();

  return (
    <>
      <FilterBar
        preset={filters.preset}
        range={range}
        available={available}
        region={region}
        regions={regions}
        compare={filters.compare}
        onPresetChange={(preset) =>
          // Custom dates start from what is on screen.
          updateFilters({ preset, customStart: range.start, customEnd: range.end })
        }
        onRangeChange={({ start, end }) =>
          updateFilters({ customStart: start, customEnd: end })
        }
        onRegionChange={(next) => updateFilters({ region: next })}
        onCompareChange={(compare) => updateFilters({ compare })}
        onReset={isFiltered ? resetFilters : undefined}
      >
        {extraFilters?.(dataset)}
      </FilterBar>
      {problem ? (
        <StatusMessage title="Check the dates" tone="error">
          {problem} Data runs from {formatDateRange(available.start, available.end)}.
        </StatusMessage>
      ) : report.data ? (
        <div
          className={report.isPlaceholderData ? styles.refreshing : styles.report}
          aria-busy={report.isPlaceholderData}
        >
          {report.isError && (
            <StatusMessage
              title="These figures could not be refreshed"
              tone="warning"
              action={<Button onClick={retry}>Try again</Button>}
            >
              {report.error.message} You are seeing the figures loaded earlier.
            </StatusMessage>
          )}
          {isEmpty(report.data) ? (
            <StatusMessage
              title="No activity for these filters"
              action={<Button onClick={resetFilters}>Reset filters</Button>}
            >
              {emptyDescription
                ? emptyDescription(report.data)
                : `There are no sales or returns between ${
                  formatDateRange(report.data.period.start, report.data.period.end)}.`}
            </StatusMessage>
          ) : (
            <>
              <p className={styles.scope}>
                {(scope ?? describeScope)(report.data)}
                {scopeNote && ` ${scopeNote(report.data)}`}
              </p>
              {children(report.data, { comparisonLabel })}
            </>
          )}
        </div>
      ) : report.isError ? (
        <LoadError error={report.error} onRetry={retry} />
      ) : (
        <LoadingPlaceholder label="Loading the report…" />
      )}
    </>
  );
}

function describeScope({ period, comparison_period: compared }: LoadedReport): string {
  const selected = formatDateRange(period.start, period.end);
  return compared
    ? `${selected}, compared with ${formatDateRange(compared.start, compared.end)}.`
    : `${selected}. No complete earlier period is available to compare totals.`;
}

function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <StatusMessage
      title="The report could not be loaded"
      tone="error"
      action={<Button onClick={onRetry}>Try again</Button>}
    >
      {error.message}
    </StatusMessage>
  );
}
