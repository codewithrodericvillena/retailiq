import type { StorePerformance } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatExactMoney, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';
import styles from './RowName.module.css';

type StoreRankingProps = {
  /** Already ordered by net revenue, highest first. */
  stores: StorePerformance[];
  comparisonLabel: string;
};

export function StoreRanking({ stores, comparisonLabel }: StoreRankingProps) {
  const highest = Math.max(...stores.map((store) => store.totals.net_revenue), 0);

  const columns: Column<StorePerformance>[] = [
    {
      key: 'store',
      header: 'Store',
      cell: (store, position) => (
        <span className={styles.row}>
          <span className={styles.rank}>{position + 1}</span>
          <span translate="no">
            {store.store_name}
            <span className={styles.detail}>
              {store.store_type === 'Online' ? 'Online channel' : `${store.region} region`}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (store) => (
        <>
          {formatWhole(store.totals.net_revenue)}
          <ShareBar value={store.totals.net_revenue} largest={highest} />
        </>
      ),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (store) => (
        <Delta
          change={relativeChange(
            store.totals.net_revenue,
            store.comparison_totals?.net_revenue ?? null,
          )}
        />
      ),
    },
    {
      key: 'profit',
      header: `Gross profit (${CURRENCY_SYMBOL})`,
      cell: (store) => formatWhole(store.totals.gross_profit),
    },
    { key: 'margin', header: 'Margin', cell: (s) => formatPercent(s.totals.gross_margin) },
    { key: 'orders', header: 'Orders', cell: (s) => formatWhole(s.totals.orders) },
    {
      key: 'order-value',
      header: 'Average order',
      cell: (s) => formatExactMoney(s.totals.average_order_value),
    },
  ];

  return (
    <Section title="Stores ranked by net revenue">
      <DataTable
        label="Store comparison"
        columns={columns}
        rows={stores}
        rowKey={(store) => store.store_code}
      />
    </Section>
  );
}
