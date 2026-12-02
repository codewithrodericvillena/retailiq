import type { CustomerGroup } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatDecimal, formatExactMoney, formatPercent, formatWhole,
} from '../lib/format-values';
import { DataTable, Section, ShareBar, type Column } from '../ui';

const NAMES: Record<string, string> = {
  new: 'New customers',
  returning: 'Returning customers',
};

type CustomerGroupsProps = {
  title: string;
  /** Names the table for assistive technology. */
  label: string;
  /** What the first column holds, for example "Group". */
  dimension: string;
  groups: CustomerGroup[];
  totalCustomers: number;
  totalRevenue: number;
};

/** Customers split by a property, with how much of the revenue each part brings. */
export function CustomerGroups({
  title, label, dimension, groups, totalCustomers, totalRevenue,
}: CustomerGroupsProps) {
  const highest = Math.max(...groups.map((group) => group.totals.net_revenue), 0);

  const columns: Column<CustomerGroup>[] = [
    { key: 'name', header: dimension, cell: (group) => NAMES[group.key] ?? group.key },
    {
      key: 'customers',
      header: 'Customers',
      cell: (group) => formatWhole(group.totals.active_customers),
    },
    {
      key: 'customer-share',
      header: 'Share of customers',
      cell: (group) =>
        formatPercent(totalCustomers > 0 ? group.totals.active_customers / totalCustomers : null),
    },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (group) => (
        <>
          {formatWhole(group.totals.net_revenue)}
          <ShareBar value={group.totals.net_revenue} largest={highest} />
        </>
      ),
    },
    {
      key: 'revenue-share',
      header: 'Share of revenue',
      cell: (group) =>
        formatPercent(totalRevenue > 0 ? group.totals.net_revenue / totalRevenue : null),
    },
    {
      key: 'order-value',
      header: 'Average order',
      cell: (group) => formatExactMoney(group.totals.average_order_value),
    },
    {
      key: 'orders',
      header: 'Orders per customer',
      cell: (group) => formatDecimal(group.totals.orders_per_customer),
    },
  ];

  return (
    <Section title={title}>
      <DataTable label={label} columns={columns} rows={groups} rowKey={(group) => group.key} />
    </Section>
  );
}
