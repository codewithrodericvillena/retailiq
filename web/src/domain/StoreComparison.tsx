import type { StoreMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column, type Sort } from '../ui';
import styles from './RowName.module.css';
import hint from './TableHint.module.css';

type StoreComparisonProps = {
  /** Already ordered by net revenue, highest first. */
  stores: StoreMember[];
  comparisonLabel: string;
  sort: Sort;
  onSortChange: (sort: Sort) => void;
};

/** Revenue per day against the average of stores of the same type; null without peers. */
export function againstPeers(store: StoreMember): number | null {
  if (store.peer_count < 2) return null;
  return relativeChange(store.totals.revenue_per_day ?? 0, store.peer_revenue_per_day);
}

export function StoreComparison({
  stores, comparisonLabel, sort, onSortChange,
}: StoreComparisonProps) {
  const highest = Math.max(...stores.map((store) => store.totals.net_revenue), 0);
  const growth = (store: StoreMember) =>
    relativeChange(store.totals.net_revenue, store.comparison_totals?.net_revenue ?? null);
  // Missing comparisons sort below every real figure.
  const low = Number.NEGATIVE_INFINITY;

  const columns: Column<StoreMember>[] = [
    {
      key: 'name',
      header: 'Store',
      sortValue: (store) => store.store_name,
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
      sortValue: (store) => store.totals.net_revenue,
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
      sortValue: (store) => growth(store) ?? low,
      cell: (store) => <Delta change={growth(store)} />,
    },
    {
      key: 'per-day',
      header: `Per day (${CURRENCY_SYMBOL})`,
      sortValue: (store) => store.totals.revenue_per_day ?? low,
      cell: (store) =>
        store.totals.revenue_per_day === null ? 'n/a' : formatWhole(store.totals.revenue_per_day),
    },
    {
      key: 'peers',
      header: 'vs similar',
      sortValue: (store) => againstPeers(store) ?? low,
      cell: (store) =>
        store.peer_count < 2
          ? <span className={hint.hint}>No similar stores</span>
          : <Delta change={againstPeers(store)} higherIsBetter />,
    },
    {
      key: 'profit',
      header: `Profit (${CURRENCY_SYMBOL})`,
      sortValue: (store) => store.totals.gross_profit,
      cell: (store) => formatWhole(store.totals.gross_profit),
    },
    {
      key: 'margin',
      header: 'Margin',
      sortValue: (store) => store.totals.gross_margin ?? low,
      cell: (store) => formatPercent(store.totals.gross_margin),
    },
    {
      key: 'returns',
      header: 'Return rate',
      sortValue: (store) => store.totals.return_rate ?? low,
      cell: (store) => formatPercent(store.totals.return_rate),
    },
    {
      key: 'discounts',
      header: 'Discount rate',
      sortValue: (store) => store.totals.discount_rate ?? low,
      cell: (store) => formatPercent(store.totals.discount_rate),
    },
  ];

  return (
    <Section title="Store comparison">
      <p className={hint.hint}>
        &ldquo;Per day&rdquo; is net revenue per trading day. &ldquo;vs similar&rdquo; compares it with the
        average of stores of the same type, so a store that opened part-way through is not judged
        on days it was closed. Profit is gross profit.
      </p>
      <DataTable
        label="Store comparison table"
        columns={columns}
        rows={stores}
        rowKey={(store) => store.key}
        sort={sort}
        onSortChange={onSortChange}
      />
    </Section>
  );
}
