import type { ReactNode } from 'react';

import type { FinanceTrendPoint, Grain } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatCompactMoney, formatMoney, formatPercent, formatWhole, MISSING,
} from '../lib/format-values';
import { DataTable, type Column } from '../ui';
import { GRAINS } from './trend-grains';
import { TrendSection } from './TrendSection';
import styles from './TrendSection.module.css';

export const FINANCE_MEASURES = [
  { value: 'profit', label: 'Gross profit' },
  { value: 'revenue', label: 'Net revenue' },
  { value: 'margin', label: 'Gross margin' },
  { value: 'cost', label: 'Cost of goods sold' },
  { value: 'discounts', label: 'Discounts' },
  { value: 'refunds', label: 'Refunds' },
] as const;

export type FinanceMeasure = (typeof FINANCE_MEASURES)[number]['value'];

type Reading = {
  pick: (point: FinanceTrendPoint) => number | null;
  pickComparison: (point: FinanceTrendPoint) => number | null;
  tick: (value: number) => string;
  exact: (value: number) => string;
};

const money = { tick: formatCompactMoney, exact: formatMoney };

const MEASURES: Record<FinanceMeasure, Reading> = {
  profit: {
    pick: (p) => p.gross_profit, pickComparison: (p) => p.comparison_gross_profit, ...money,
  },
  revenue: {
    pick: (p) => p.net_revenue, pickComparison: (p) => p.comparison_net_revenue, ...money,
  },
  margin: {
    pick: (p) => p.gross_margin,
    pickComparison: (p) => p.comparison_gross_margin,
    tick: formatPercent,
    exact: formatPercent,
  },
  cost: {
    pick: (p) => p.cost_of_goods_sold, pickComparison: (p) => p.comparison_cost_of_goods_sold,
    ...money,
  },
  discounts: {
    pick: (p) => p.discounts, pickComparison: (p) => p.comparison_discounts, ...money,
  },
  refunds: {
    pick: (p) => p.refunds, pickComparison: (p) => p.comparison_refunds, ...money,
  },
};

type FinanceTrendProps = {
  trend: FinanceTrendPoint[];
  granularity: Grain;
  measure: FinanceMeasure;
  /** For example "Previous year". */
  comparisonLabel: string;
  /** The control that chooses the measure. */
  controls: ReactNode;
};

export function FinanceTrend({
  trend, granularity, measure, comparisonLabel, controls,
}: FinanceTrendProps) {
  const { by, unit, axis, label } = GRAINS[granularity];
  const { pick, pickComparison, tick, exact } = MEASURES[measure];
  const name = FINANCE_MEASURES.find((option) => option.value === measure)?.label ?? '';
  const hasComparison = trend.some((point) => point.comparison_net_revenue !== null);
  const hasPartial = trend.some((point) => point.is_partial);
  // A margin is undefined in a bucket with no revenue; the line skips it.
  const orGap = (value: number | null) => value ?? Number.NaN;

  const columns: Column<FinanceTrendPoint>[] = [
    {
      key: 'period',
      header: 'Period',
      cell: (point) => `${label(point.period_start)}${point.is_partial ? ' (partial)' : ''}`,
    },
    { key: 'revenue', header: `Net revenue (${CURRENCY_SYMBOL})`, cell: (p) => formatWhole(p.net_revenue) },
    { key: 'cost', header: `Cost (${CURRENCY_SYMBOL})`, cell: (p) => formatWhole(p.cost_of_goods_sold) },
    { key: 'profit', header: `Gross profit (${CURRENCY_SYMBOL})`, cell: (p) => formatWhole(p.gross_profit) },
    { key: 'margin', header: 'Margin', cell: (p) => formatPercent(p.gross_margin) },
    { key: 'discounts', header: `Discounts (${CURRENCY_SYMBOL})`, cell: (p) => formatWhole(p.discounts) },
    { key: 'refunds', header: `Refunds (${CURRENCY_SYMBOL})`, cell: (p) => formatWhole(p.refunds) },
    ...(hasComparison
      ? [{
        key: 'profit-before',
        header: `Profit, ${comparisonLabel.toLowerCase()} (${CURRENCY_SYMBOL})`,
        cell: (p: FinanceTrendPoint) =>
          p.comparison_gross_profit === null ? MISSING : formatWhole(p.comparison_gross_profit),
      }]
      : []),
  ];

  return (
    <TrendSection
      title={`${name} by ${by}`}
      controls={controls}
      points={trend.map((point) => ({
        date: point.period_start,
        value: orGap(pick(point)),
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
      formatTick={tick}
      formatValue={exact}
      table={
        <DataTable
          label="Finance trend values"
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
    </TrendSection>
  );
}
