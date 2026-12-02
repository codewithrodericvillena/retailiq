import type { Segment } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatDecimal, formatPercent, formatWhole,
} from '../lib/format-values';
import { DataTable, Section, type Column } from '../ui';
import rowStyles from './RowName.module.css';
import styles from './TableHint.module.css';

/** In plain words; the scoring itself is in analytics.customer_rfm. */
const DESCRIPTIONS: Record<string, string> = {
  Champions: 'Ordered recently and often',
  Loyal: 'Order regularly, fairly recently',
  Promising: 'Ordered recently, not yet often',
  'Needs attention': 'Last order a while ago, few orders',
  'At risk': 'Used to order often, gone quiet',
  Hibernating: 'Ordered rarely, and not recently',
};

type CustomerSegmentsProps = {
  /** Already in segment order, best customers first. */
  segments: Segment[];
  /** The date the segments are as at, written out. */
  asOf: string;
};

export function CustomerSegments({ segments, asOf }: CustomerSegmentsProps) {
  const customers = segments.reduce((sum, row) => sum + row.customers, 0);
  const revenue = segments.reduce((sum, row) => sum + row.net_revenue_12m, 0);

  const columns: Column<Segment>[] = [
    {
      key: 'segment',
      header: 'Segment',
      cell: (row) => (
        <span>
          {row.segment}
          <span className={rowStyles.detail}>{DESCRIPTIONS[row.segment]}</span>
        </span>
      ),
    },
    { key: 'customers', header: 'Customers', cell: (row) => formatWhole(row.customers) },
    {
      key: 'customer-share',
      header: 'Share of customers',
      cell: (row) => formatPercent(customers > 0 ? row.customers / customers : null),
    },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (row) => formatWhole(row.net_revenue_12m),
    },
    {
      key: 'revenue-share',
      header: 'Share of revenue',
      cell: (row) => formatPercent(revenue > 0 ? row.net_revenue_12m / revenue : null),
    },
    {
      key: 'orders',
      header: 'Orders per customer',
      cell: (row) => formatDecimal(row.average_orders_12m),
    },
    {
      key: 'recency',
      header: 'Days since order',
      cell: (row) => formatWhole(row.average_recency_days),
    },
    {
      key: 'lifetime',
      header: `Lifetime value (${CURRENCY_SYMBOL})`,
      cell: (row) => formatWhole(row.average_lifetime_value),
    },
  ];

  return (
    <Section title="Customer segments">
      <p className={styles.hint}>
        Customers scored on recency and frequency as at {asOf}. Revenue and orders are for the 12
        months to that date; orders, days since the last order and lifetime value are averages per
        customer.
      </p>
      <DataTable
        label="Customer segments table"
        columns={columns}
        rows={segments}
        rowKey={(row) => row.segment}
      />
    </Section>
  );
}
