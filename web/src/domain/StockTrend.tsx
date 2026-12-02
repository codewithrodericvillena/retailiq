import type { ReactNode } from 'react';

import type { StockCount } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatCompactMoney, formatDate, formatMoney, formatShortDate, formatWhole,
} from '../lib/format-values';
import { DataTable, Section, type Column } from '../ui';
import { TrendSection } from './TrendSection';
import styles from './TrendSection.module.css';

export const STOCK_MEASURES = [
  { value: 'value', label: 'Inventory value' },
  { value: 'units', label: 'Units on hand' },
  { value: 'reorder', label: 'Items at or below reorder point' },
] as const;

export type StockMeasure = (typeof STOCK_MEASURES)[number]['value'];

const MEASURES = {
  value: {
    pick: (count: StockCount) => count.inventory_value,
    tick: formatCompactMoney,
    exact: formatMoney,
  },
  units: {
    pick: (count: StockCount) => count.units_on_hand,
    tick: formatWhole,
    exact: formatWhole,
  },
  reorder: {
    pick: (count: StockCount) => count.items_below_reorder,
    tick: formatWhole,
    exact: formatWhole,
  },
} as const;

const TITLE = 'Stock at each weekly count';

const COLUMNS: Column<StockCount>[] = [
  { key: 'date', header: 'Count date', cell: (count) => formatDate(count.snapshot_date) },
  {
    key: 'value',
    header: `Inventory value (${CURRENCY_SYMBOL})`,
    cell: (count) => formatWhole(count.inventory_value),
  },
  { key: 'units', header: 'Units on hand', cell: (count) => formatWhole(count.units_on_hand) },
  {
    key: 'reorder',
    header: 'Items at or below reorder point',
    cell: (count) => formatWhole(count.items_below_reorder),
  },
];

type StockTrendProps = {
  trend: StockCount[];
  measure: StockMeasure;
  /** The control that chooses the measure. */
  controls: ReactNode;
};

/** Stock at every weekly count in the period. */
export function StockTrend({ trend, measure, controls }: StockTrendProps) {
  const { pick, tick, exact } = MEASURES[measure];

  if (trend.length === 0) {
    return (
      <Section title={TITLE}>
        <p className={styles.note}>
          No weekly count falls inside the selected period. The figures above come from the
          latest count before it.
        </p>
      </Section>
    );
  }

  return (
    <TrendSection
      title={TITLE}
      controls={controls}
      points={trend.map((count) => ({
        date: count.snapshot_date,
        value: pick(count),
        comparison: null,
        isPartial: false,
      }))}
      comparisonLabel={null}
      formatAxis={formatShortDate}
      formatLabel={formatDate}
      formatTick={tick}
      formatValue={exact}
      table={
        <DataTable
          label="Stock count values"
          columns={COLUMNS}
          rows={trend}
          rowKey={(count) => count.snapshot_date}
          isHeightLimited
        />
      }
    />
  );
}
