import type { StorePerformance } from '../api/api-types';
import {
  formatCount, formatExactMoney, formatMoney, formatPercent, relativeChange,
} from '../lib/format-values';
import { Delta, Panel } from '../ui';
import styles from './StoreRanking.module.css';

type StoreRankingProps = {
  /** Already ordered by net revenue, highest first. */
  stores: StorePerformance[];
  comparisonLabel: string;
};

export function StoreRanking({ stores, comparisonLabel }: StoreRankingProps) {
  const highest = Math.max(...stores.map((store) => store.totals.net_revenue), 0);

  return (
    <Panel title="Stores ranked by net revenue">
      <p className={styles.hint}>Scroll the table sideways to see all figures.</p>
      {/* Keyboard users need focus on the region to scroll it sideways. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className={styles.scroll} tabIndex={0} role="region" aria-label="Store comparison">
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.store}>Store</th>
              <th scope="col">Net revenue</th>
              <th scope="col">vs {comparisonLabel}</th>
              <th scope="col">Gross profit</th>
              <th scope="col">Margin</th>
              <th scope="col">Orders</th>
              <th scope="col">Avg. order</th>
            </tr>
          </thead>
          <tbody>
            {stores.map((store, index) => (
              <tr key={store.store_code}>
                <th scope="row" className={styles.store}>
                  <span className={styles.storeCell}>
                    <span className={styles.rank}>{index + 1}</span>
                    <span>
                      {store.store_name}
                      <span className={styles.detail}>
                        {store.store_type === 'Online'
                          ? 'Online channel'
                          : `${store.region} region`}
                      </span>
                    </span>
                  </span>
                </th>
                <td>
                  {formatMoney(store.totals.net_revenue)}
                  <meter
                    className={styles.share}
                    min={0}
                    max={highest || 1}
                    value={Math.max(store.totals.net_revenue, 0)}
                    aria-hidden="true"
                  />
                </td>
                <td>
                  <Delta
                    change={relativeChange(
                      store.totals.net_revenue,
                      store.comparison_totals?.net_revenue ?? null,
                    )}
                  />
                </td>
                <td>{formatMoney(store.totals.gross_profit)}</td>
                <td>{formatPercent(store.totals.gross_margin)}</td>
                <td>{formatCount(store.totals.orders)}</td>
                <td>{formatExactMoney(store.totals.average_order_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
