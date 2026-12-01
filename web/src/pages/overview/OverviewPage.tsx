import type { ReportApi } from '../../api/api-client';
import type { Dataset, Overview } from '../../api/api-types';
import { useDataset, useOverview } from '../../api/useReportQueries';
import {
  FilterBar, MetricDefinitions, MetricSummary, RevenueTrend, StoreRanking,
} from '../../domain';
import { formatDateRange } from '../../lib/format-values';
import { presetRange, rangeProblem } from '../../lib/report-periods';
import { Button, LoadingPlaceholder, StatusMessage } from '../../ui';
import styles from './OverviewPage.module.css';
import { DEFAULT_FILTERS, useReportFilters } from './useReportFilters';

export function OverviewPage({ api }: { api: ReportApi }) {
  const dataset = useDataset(api);

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Executive overview</h1>
      {dataset.isPending ? (
        <LoadingPlaceholder label="Loading the warehouse summary" />
      ) : dataset.isError ? (
        <LoadError error={dataset.error} onRetry={() => void dataset.refetch()} />
      ) : (
        <Report api={api} dataset={dataset.data} />
      )}
    </div>
  );
}

function Report({ api, dataset }: { api: ReportApi; dataset: Dataset }) {
  const [filters, updateFilters] = useReportFilters();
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
  const overview = useOverview(
    api,
    range && !problem ? { ...range, region, compare: filters.compare } : null,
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
      />
      {problem ? (
        <StatusMessage title="Check the dates" tone="error">
          {problem} Data runs from {formatDateRange(available.start, available.end)}.
        </StatusMessage>
      ) : overview.isPending ? (
        <LoadingPlaceholder label="Loading the report" />
      ) : overview.isError ? (
        <LoadError error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <div
          className={overview.isPlaceholderData ? styles.refreshing : styles.report}
          aria-busy={overview.isPlaceholderData}
        >
          <ReportBody
            overview={overview.data}
            comparisonLabel={comparisonLabel}
            onReset={() => updateFilters(DEFAULT_FILTERS)}
          />
        </div>
      )}
    </>
  );
}

type ReportBodyProps = { overview: Overview; comparisonLabel: string; onReset: () => void };

function ReportBody({ overview, comparisonLabel, onReset }: ReportBodyProps) {
  const { period, comparison_period: compared, totals } = overview;

  if (overview.stores.length === 0) {
    return (
      <StatusMessage
        title="No activity for these filters"
        action={<Button onClick={onReset}>Reset filters</Button>}
      >
        There are no sales or returns between {formatDateRange(period.start, period.end)}.
      </StatusMessage>
    );
  }

  return (
    <>
      <p className={styles.scope}>
        {formatDateRange(period.start, period.end)}
        {compared
          ? `, compared with ${formatDateRange(compared.start, compared.end)}`
          : '. No complete earlier period is available to compare totals.'}
      </p>
      <MetricSummary
        totals={totals}
        comparison={overview.comparison_totals}
        comparisonLabel={comparisonLabel.toLowerCase()}
      />
      <RevenueTrend
        trend={overview.trend}
        granularity={overview.granularity}
        comparisonLabel={comparisonLabel}
      />
      <StoreRanking stores={overview.stores} comparisonLabel={comparisonLabel.toLowerCase()} />
      <MetricDefinitions />
    </>
  );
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
