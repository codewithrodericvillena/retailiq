import type { ReactNode } from 'react';

import type { Metrics } from '../api/api-types';
import {
  formatCount, formatExactMoney, formatMoney, formatPercent, relativeChange,
} from '../lib/format-values';
import { Delta } from '../ui';
import styles from './MetricSummary.module.css';

type MetricSummaryProps = {
  totals: Metrics;
  comparison: Metrics | null;
  /** For example "previous year". */
  comparisonLabel: string;
};

/** Revenue and its growth lead; the other figures support them. */
export function MetricSummary({ totals, comparison, comparisonLabel }: MetricSummaryProps) {
  const growth = (current: number | null, previous: number | null | undefined) =>
    current === null ? null : relativeChange(current, previous ?? null);
  const pointChange = (current: number | null, previous: number | null | undefined) =>
    current === null || previous === null || previous === undefined ? null : current - previous;

  return (
    <section className={styles.summary} aria-label="Key figures">
      <div className={styles.headline}>
        <h2 className={styles.label}>Net revenue</h2>
        <p className={styles.hero}>{formatMoney(totals.net_revenue)}</p>
        <p>
          <Delta change={growth(totals.net_revenue, comparison?.net_revenue)} />
          {comparison && <span className={styles.context}> vs {comparisonLabel}</span>}
        </p>
      </div>
      <dl className={styles.metrics}>
        <Metric label="Gross profit" value={formatMoney(totals.gross_profit)}>
          <Delta change={growth(totals.gross_profit, comparison?.gross_profit)} />
        </Metric>
        <Metric label="Gross margin" value={formatPercent(totals.gross_margin)}>
          <Delta
            unit="points"
            change={pointChange(totals.gross_margin, comparison?.gross_margin)}
          />
        </Metric>
        <Metric label="Orders" value={formatCount(totals.orders)}>
          <Delta change={growth(totals.orders, comparison?.orders)} />
        </Metric>
        <Metric label="Average order value" value={formatExactMoney(totals.average_order_value)}>
          <Delta
            change={growth(totals.average_order_value, comparison?.average_order_value)}
          />
        </Metric>
        <Metric label="Return rate" value={formatPercent(totals.return_rate)}>
          <Delta
            unit="points"
            higherIsBetter={false}
            change={pointChange(totals.return_rate, comparison?.return_rate)}
          />
        </Metric>
      </dl>
    </section>
  );
}

type MetricProps = { label: string; value: string; children: ReactNode };

function Metric({ label, value, children }: MetricProps) {
  return (
    <div className={styles.metric}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      <dd className={styles.change}>{children}</dd>
    </div>
  );
}
