import { useState } from 'react';

import type { TopCustomer } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatDate, formatExactMoney, formatWhole,
} from '../lib/format-values';
import { Button, DataTable, Section, type Column } from '../ui';
import rowStyles from './RowName.module.css';
import styles from './TableHint.module.css';

const TOP_COUNT = 10;

type TopCustomersProps = {
  /** Already ordered by net revenue in the period, highest first. */
  customers: TopCustomer[];
};

const COLUMNS: Column<TopCustomer>[] = [
  {
    key: 'customer',
    header: 'Customer',
    cell: (customer, position) => (
      <span className={rowStyles.row}>
        <span className={rowStyles.rank}>{position + 1}</span>
        <span translate="no">
          {customer.customer_name}
          <span className={rowStyles.detail}>
            {customer.customer_code} · {customer.region}
          </span>
        </span>
      </span>
    ),
  },
  { key: 'segment', header: 'Segment', isText: true, cell: (customer) => customer.segment },
  { key: 'orders', header: 'Orders', cell: (customer) => formatWhole(customer.orders) },
  {
    key: 'revenue',
    header: `Net revenue (${CURRENCY_SYMBOL})`,
    cell: (customer) => formatWhole(customer.net_revenue),
  },
  {
    key: 'order-value',
    header: 'Average order',
    cell: (customer) => formatExactMoney(customer.average_order_value),
  },
  { key: 'last', header: 'Last order', cell: (customer) => formatDate(customer.last_order) },
  {
    key: 'lifetime',
    header: `Lifetime value (${CURRENCY_SYMBOL})`,
    cell: (customer) => formatWhole(customer.lifetime_value),
  },
];

export function TopCustomers({ customers }: TopCustomersProps) {
  const [isEverythingShown, setIsEverythingShown] = useState(false);

  return (
    <Section
      title="Top customers"
      actions={
        customers.length > TOP_COUNT && (
          <Button onClick={() => setIsEverythingShown(!isEverythingShown)}>
            {isEverythingShown ? `Show ${TOP_COUNT} rows` : `Show top ${customers.length}`}
          </Button>
        )
      }
    >
      <p className={styles.hint}>Ranked by net revenue in the selected period.</p>
      <DataTable
        label="Top customers table"
        columns={COLUMNS}
        rows={customers}
        rowKey={(customer) => customer.customer_code}
        limit={isEverythingShown ? undefined : TOP_COUNT}
      />
    </Section>
  );
}
