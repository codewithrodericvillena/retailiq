import { useState } from 'react';

import type { StockAlert } from '../api/api-types';
import { formatWhole } from '../lib/format-values';
import { Button, DataTable, Section, type Column } from '../ui';
import rowStyles from './RowName.module.css';
import styles from './TableHint.module.css';
import { formatCover } from './stock-cover';

const TOP_COUNT = 10;

type StockAlertsProps = {
  /** Already ordered by urgency: stock-outs first, then the shortest cover. */
  alerts: StockAlert[];
};

function status(alert: StockAlert): string {
  if (alert.is_out_of_stock) return 'Out of stock';
  return alert.quantity_on_hand === alert.reorder_point ? 'At reorder point' : 'Below reorder point';
}

const COLUMNS: Column<StockAlert>[] = [
  {
    key: 'product',
    header: 'Product',
    cell: (alert) => (
      <span>
        {alert.product_name}
        <span className={rowStyles.detail}>{alert.category}</span>
      </span>
    ),
  },
  {
    key: 'store',
    header: 'Store',
    isText: true,
    cell: (alert) => (
      <span translate="no">
        {alert.store_name}
        <span className={rowStyles.detail}>{alert.region}</span>
      </span>
    ),
  },
  { key: 'status', header: 'Status', isText: true, cell: status },
  { key: 'on-hand', header: 'On hand', cell: (alert) => formatWhole(alert.quantity_on_hand) },
  { key: 'reorder', header: 'Reorder point', cell: (alert) => formatWhole(alert.reorder_point) },
  {
    key: 'cover',
    header: 'Weeks of cover',
    cell: (alert) => formatCover({ ...alert, units_on_hand: alert.quantity_on_hand }),
  },
];

/** The store-product items that need ordering, most urgent first. */
export function StockAlerts({ alerts }: StockAlertsProps) {
  const [isEverythingShown, setIsEverythingShown] = useState(false);

  if (alerts.length === 0) {
    return (
      <Section title="Stock alerts">
        <p className={styles.hint}>
          Nothing needs reordering: no item is at or below its reorder point at this count.
        </p>
      </Section>
    );
  }

  return (
    <Section
      title="Stock alerts"
      actions={
        alerts.length > TOP_COUNT && (
          <Button onClick={() => setIsEverythingShown(!isEverythingShown)}>
            {isEverythingShown ? `Show ${TOP_COUNT} rows` : `Show all ${alerts.length} alerts`}
          </Button>
        )
      }
    >
      <p className={styles.hint}>
        {alerts.length} {alerts.length === 1 ? 'item is' : 'items are'} at or below the reorder
        point, ordered by urgency.
      </p>
      <DataTable
        label="Stock alerts table"
        columns={COLUMNS}
        rows={alerts}
        rowKey={(alert) => `${alert.store_code}/${alert.product_code}`}
        limit={isEverythingShown ? undefined : TOP_COUNT}
      />
    </Section>
  );
}
