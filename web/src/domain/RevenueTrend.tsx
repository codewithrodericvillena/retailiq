import { lazy, Suspense, useState, type ReactNode } from 'react';

import type { Grain, TrendPoint } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatDate, formatMonth, formatShortDate, formatWhole, formatYear,
  MISSING, relativeChange,
} from '../lib/format-values';
import { Button, DataTable, Delta, Section, type Column } from '../ui';
import styles from './RevenueTrend.module.css';

const TrendChart = lazy(() => import('./TrendChart'));

const GRAINS = {
  day: { title: 'Net revenue by day', unit: 'days', axis: formatShortDate, label: formatDate },
  month: { title: 'Net revenue by month', unit: 'months', axis: formatMonth, label: formatMonth },
  year: { title: 'Net revenue by year', unit: 'years', axis: formatYear, label: formatYear },
} as const;

type RevenueTrendProps = {
  trend: TrendPoint[];
  granularity: Grain;
  /** For example "Previous year". */
  comparisonLabel: string;
  /** Extra controls shown beside the table switch. */
  controls?: ReactNode;
};

export function RevenueTrend({
  trend, granularity, comparisonLabel, controls,
}: RevenueTrendProps) {
  const [isTableShown, setIsTableShown] = useState(false);
  const hasComparison = trend.some((point) => point.comparison_net_revenue !== null);
  const hasPartial = trend.some((point) => point.is_partial);
  const { title, unit, axis, label } = GRAINS[granularity];

  return (
    <Section
      title={title}
      actions={
        <div className={styles.actions}>
          {controls}
          <Button onClick={() => setIsTableShown(!isTableShown)}>
            {isTableShown ? 'Show chart' : 'Show table'}
          </Button>
        </div>
      }
    >
      {isTableShown ? (
        <DataTable
          label="Revenue values"
          columns={trendColumns(label, hasComparison ? comparisonLabel : null)}
          rows={trend}
          rowKey={(point) => point.period_start}
          isHeightLimited
        />
      ) : (
        <figure className={styles.figure}>
          <ul className={styles.legend}>
            <li className={styles.current}>Selected period</li>
            {hasComparison && <li className={styles.comparison}>{comparisonLabel}</li>}
          </ul>
          {/* The box keeps its height while the chart code loads. */}
          <div className={styles.plot}>
            <Suspense fallback={<p role="status">Loading the chart…</p>}>
              <TrendChart
                trend={trend}
                title={title}
                comparisonLabel={comparisonLabel}
                formatAxis={axis}
                formatLabel={label}
              />
            </Suspense>
          </div>
        </figure>
      )}
      {!hasComparison && (
        <p className={styles.note}>There is no earlier data to compare with this period.</p>
      )}
      {hasPartial && (
        <p className={styles.note}>
          Partial {unit} (hollow points) include only the selected days, in both periods.
        </p>
      )}
    </Section>
  );
}

function trendColumns(
  formatLabel: (isoDate: string) => string,
  comparisonLabel: string | null,
): Column<TrendPoint>[] {
  const columns: Column<TrendPoint>[] = [
    {
      key: 'period',
      header: 'Period',
      cell: (point) => `${formatLabel(point.period_start)}${point.is_partial ? ' (partial)' : ''}`,
    },
    {
      key: 'current',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (point) => formatWhole(point.net_revenue),
    },
  ];
  if (!comparisonLabel) return columns;
  return [
    ...columns,
    {
      key: 'comparison',
      header: `${comparisonLabel} (${CURRENCY_SYMBOL})`,
      cell: (point) =>
        point.comparison_net_revenue === null
          ? MISSING
          : formatWhole(point.comparison_net_revenue),
    },
    {
      key: 'change',
      header: 'Change',
      cell: (point) => (
        <Delta change={relativeChange(point.net_revenue, point.comparison_net_revenue)} />
      ),
    },
  ];
}
