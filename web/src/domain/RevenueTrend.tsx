import type { ReactNode } from 'react';

import type { Grain, TrendPoint } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatCompactMoney, formatDate, formatMoney, formatMonth, formatShortDate,
  formatWhole, formatYear, MISSING, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, type Column } from '../ui';
import { TrendSection } from './TrendSection';
import styles from './TrendSection.module.css';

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
  const hasComparison = trend.some((point) => point.comparison_net_revenue !== null);
  const hasPartial = trend.some((point) => point.is_partial);
  const { title, unit, axis, label } = GRAINS[granularity];

  return (
    <TrendSection
      title={title}
      controls={controls}
      points={trend.map((point) => ({
        date: point.period_start,
        value: point.net_revenue,
        comparison: point.comparison_net_revenue,
        isPartial: point.is_partial,
      }))}
      comparisonLabel={comparisonLabel}
      legend={{
        selected: 'Selected period',
        comparison: hasComparison ? comparisonLabel : undefined,
      }}
      formatAxis={axis}
      formatLabel={label}
      formatTick={formatCompactMoney}
      formatValue={formatMoney}
      table={
        <DataTable
          label="Revenue values"
          columns={trendColumns(label, hasComparison ? comparisonLabel : null)}
          rows={trend}
          rowKey={(point) => point.period_start}
          isHeightLimited
        />
      }
    >
      {!hasComparison && (
        <p className={styles.note}>There is no earlier data to compare with this period.</p>
      )}
      {hasPartial && (
        <p className={styles.note}>
          Partial {unit} (hollow points) include only the selected days, in both periods.
        </p>
      )}
    </TrendSection>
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
