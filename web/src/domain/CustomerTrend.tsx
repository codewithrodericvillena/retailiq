import type { ReactNode } from 'react';

import type { CustomerTrendPoint, Grain } from '../api/api-types';
import { formatWhole, MISSING } from '../lib/format-values';
import { DataTable, type Column } from '../ui';
import { GRAINS } from './trend-grains';
import { TrendSection } from './TrendSection';
import styles from './TrendSection.module.css';

export const CUSTOMER_MEASURES = [
  { value: 'active', label: 'Active customers' },
  { value: 'new', label: 'New customers' },
] as const;

export type CustomerMeasure = (typeof CUSTOMER_MEASURES)[number]['value'];

const MEASURES = {
  active: {
    noun: 'Active customers',
    pick: (point: CustomerTrendPoint) => point.active_customers,
    pickComparison: (point: CustomerTrendPoint) => point.comparison_active_customers,
  },
  new: {
    noun: 'New customers',
    pick: (point: CustomerTrendPoint) => point.new_customers,
    pickComparison: (point: CustomerTrendPoint) => point.comparison_new_customers,
  },
} as const;

type CustomerTrendProps = {
  trend: CustomerTrendPoint[];
  granularity: Grain;
  measure: CustomerMeasure;
  /** For example "Previous year". */
  comparisonLabel: string;
  /** The control that chooses the measure. */
  controls: ReactNode;
};

export function CustomerTrend({
  trend, granularity, measure, comparisonLabel, controls,
}: CustomerTrendProps) {
  const { by, unit, axis, label } = GRAINS[granularity];
  const { noun, pick, pickComparison } = MEASURES[measure];
  const hasComparison = trend.some((point) => point.comparison_active_customers !== null);
  const hasPartial = trend.some((point) => point.is_partial);

  const columns: Column<CustomerTrendPoint>[] = [
    {
      key: 'period',
      header: 'Period',
      cell: (point) => `${label(point.period_start)}${point.is_partial ? ' (partial)' : ''}`,
    },
    { key: 'active', header: 'Active customers', cell: (p) => formatWhole(p.active_customers) },
    { key: 'new', header: 'New customers', cell: (p) => formatWhole(p.new_customers) },
    ...(hasComparison
      ? [
        {
          key: 'active-before',
          header: `Active, ${comparisonLabel.toLowerCase()}`,
          cell: (p: CustomerTrendPoint) => orMissing(p.comparison_active_customers),
        },
        {
          key: 'new-before',
          header: `New, ${comparisonLabel.toLowerCase()}`,
          cell: (p: CustomerTrendPoint) => orMissing(p.comparison_new_customers),
        },
      ]
      : []),
  ];

  return (
    <TrendSection
      title={`${noun} by ${by}`}
      controls={controls}
      points={trend.map((point) => ({
        date: point.period_start,
        value: pick(point),
        comparison: pickComparison(point),
        isPartial: point.is_partial,
      }))}
      comparisonLabel={comparisonLabel}
      legend={{
        selected: 'Selected period',
        comparison: hasComparison ? comparisonLabel : undefined,
      }}
      formatAxis={axis}
      formatLabel={label}
      formatTick={formatWhole}
      formatValue={formatWhole}
      table={
        <DataTable
          label="Customer trend values"
          columns={columns}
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
      <p className={styles.note}>
        Each customer is counted once in a {by}. A new customer signed up within the selected
        period.
      </p>
    </TrendSection>
  );
}

const orMissing = (value: number | null) => (value === null ? MISSING : formatWhole(value));
