import { lazy, Suspense, useState } from 'react';

import type { Grain, StoreMember, StoreTrendPoint } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatCompactMoney, formatMoney, formatWhole, MISSING, relativeChange,
} from '../lib/format-values';
import { Button, DataTable, Delta, Section, type Column } from '../ui';
import panel from './StoreTrends.module.css';
import { GRAINS } from './trend-grains';
import styles from './TrendSection.module.css';

const MiniTrendChart = lazy(() => import('./MiniTrendChart'));

type StoreTrendsProps = {
  /** Already ordered by net revenue, highest first. */
  stores: StoreMember[];
  trend: StoreTrendPoint[];
  granularity: Grain;
  /** For example "Previous year". */
  comparisonLabel: string;
};

/** One small chart per store, all on the same scale, so the stores can be compared by eye. */
export function StoreTrends({ stores, trend, granularity, comparisonLabel }: StoreTrendsProps) {
  const [isTableShown, setIsTableShown] = useState(false);
  const { by, unit, label } = GRAINS[granularity];
  const hasComparison = trend.some((point) => point.comparison_net_revenue !== null);
  const hasPartial = trend.some((point) => point.is_partial);
  const ceiling = Math.max(
    ...trend.map((point) => Math.max(point.net_revenue, point.comparison_net_revenue ?? 0)), 0,
  );
  const byStore = new Map<string, StoreTrendPoint[]>();
  for (const point of trend) {
    byStore.set(point.store_code, [...(byStore.get(point.store_code) ?? []), point]);
  }

  return (
    <Section
      title={`Net revenue by ${by}, store by store`}
      actions={
        <Button onClick={() => setIsTableShown(!isTableShown)}>
          {isTableShown ? 'Show charts' : 'Show table'}
        </Button>
      }
    >
      {isTableShown ? (
        <DataTable
          label="Store revenue by period"
          columns={tableColumns(stores, byStore, label)}
          rows={periods(trend)}
          rowKey={(row) => row}
          isHeightLimited
        />
      ) : (
        <div className={styles.figure}>
          <ul className={styles.legend}>
            <li className={styles.current}>Selected period</li>
            {hasComparison && <li className={styles.comparison}>{comparisonLabel}</li>}
          </ul>
          <ul className={panel.grid}>
            {stores.map((store) => {
              const points = byStore.get(store.key) ?? [];
              const change = relativeChange(
                store.totals.net_revenue, store.comparison_totals?.net_revenue ?? null);
              return (
                <li key={store.key} className={panel.panel}>
                  <h3 className={panel.name} translate="no">{store.store_name}</h3>
                  <p className={panel.total}>
                    {formatMoney(store.totals.net_revenue)}{' '}
                    {store.comparison_totals && <Delta change={change} />}
                  </p>
                  <div className={panel.plot}>
                    <Suspense fallback={<p role="status">Loading the chart…</p>}>
                      <MiniTrendChart
                        points={points.map((point) => ({
                          date: point.period_start,
                          value: point.net_revenue,
                          comparison: point.comparison_net_revenue,
                          isPartial: point.is_partial,
                        }))}
                        title={store.store_name}
                        ceiling={ceiling}
                        comparisonLabel={hasComparison ? comparisonLabel : null}
                        formatLabel={label}
                        formatValue={formatMoney}
                      />
                    </Suspense>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className={styles.note}>
            Every chart uses the same scale, from {CURRENCY_SYMBOL}0 to {formatCompactMoney(ceiling)}{' '}
            in a {by}. Hover a chart for values.
          </p>
        </div>
      )}
      {hasPartial && (
        <p className={styles.note}>
          Partial {unit} include only the selected days, in both periods.
        </p>
      )}
    </Section>
  );
}

function periods(trend: StoreTrendPoint[]): string[] {
  return [...new Set(trend.map((point) => point.period_start))];
}

function tableColumns(
  stores: StoreMember[],
  byStore: Map<string, StoreTrendPoint[]>,
  formatLabel: (isoDate: string) => string,
): Column<string>[] {
  return [
    { key: 'period', header: 'Period', cell: (start) => formatLabel(start) },
    ...stores.map((store) => ({
      key: store.key,
      header: `${store.store_name} (${CURRENCY_SYMBOL})`,
      cell: (start: string) => {
        const point = byStore.get(store.key)?.find((p) => p.period_start === start);
        return point ? formatWhole(point.net_revenue) : MISSING;
      },
    })),
  ];
}
